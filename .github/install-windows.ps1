$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false

function Install-Web2DeskDependencies {
    & vp install --frozen-lockfile
    if ($LASTEXITCODE -eq 0) {
        & node ./node_modules/electron/install.js
    }
}

if ($env:WEB2DESK_DEBUG_CI -ne 'true') {
    Write-Host 'ProcMon tracing is disabled.'
    Install-Web2DeskDependencies
    exit $LASTEXITCODE
}

# PMC layout and field IDs: https://github.com/eronnen/procmon-parser/blob/main/docs/PMC%20Format.md
# ProcMon ORs rules on Path and ANDs them with Event Class. The path segments also
# match when preceding directories, such as the runner profile, use short names.
function New-ProcmonConfig($Path) {
    $includes = @(
        @{ Column = 40082; Relation = 0; Value = 'File System' }
        @{ Column = 40071; Relation = 6; Value = '\electron-download-' }
        @{ Column = 40071; Relation = 6; Value = '\electron\Cache\' }
        @{ Column = 40071; Relation = 5; Value = '\electron\Cache' }
    )
    $rules = [IO.MemoryStream]::new()
    $writer = [IO.BinaryWriter]::new($rules)
    try {
        $writer.Write([byte]1)
        $writer.Write([uint32]$includes.Count)
        foreach ($rule in $includes) {
            $value = [Text.Encoding]::Unicode.GetBytes($rule.Value + "`0")
            $writer.Write([uint32]$rule.Column)
            $writer.Write([uint32]$rule.Relation)
            $writer.Write([byte]1) # Include
            $writer.Write([uint32]$value.Length)
            $writer.Write($value)
            $writer.Write([uint32]0)
            $writer.Write([uint32]0)
        }
        $filter = $rules.ToArray()
    } finally {
        $writer.Dispose()
    }

    # Time of Day, Process Name, Operation, Result, Path
    $columns = [uint32[]](40078, 40053, 40055, 40056, 40071)
    $columnMap = [uint32[]]::new(64)
    $widths = [uint16[]]::new(64)
    [Array]::Copy($columns, $columnMap, $columns.Length)
    [Array]::Copy([uint16[]](120, 160, 180, 160, 360), $widths, $columns.Length)
    $columnMapBytes = [byte[]]::new(256)
    $widthBytes = [byte[]]::new(128)
    [Buffer]::BlockCopy($columnMap, 0, $columnMapBytes, 0, $columnMapBytes.Length)
    [Buffer]::BlockCopy($widths, 0, $widthBytes, 0, $widthBytes.Length)

    $writer = [IO.BinaryWriter]::new([IO.File]::Create($Path))
    try {
        $records = [ordered]@{
            Columns = $widthBytes
            ColumnCount = [BitConverter]::GetBytes([uint32]$columns.Length)
            ColumnMap = $columnMapBytes
            DestructiveFilter = [BitConverter]::GetBytes([uint32]1)
            FilterRules = $filter
        }
        foreach ($record in $records.GetEnumerator()) {
            $name = [Text.Encoding]::Unicode.GetBytes($record.Key + "`0")
            $writer.Write([uint32](16 + $name.Length + $record.Value.Length))
            $writer.Write([uint32]16)
            $writer.Write([uint32](16 + $name.Length))
            $writer.Write([uint32]$record.Value.Length)
            $writer.Write($name)
            $writer.Write($record.Value)
        }
    } finally {
        $writer.Dispose()
    }
    return ,$filter
}

function Read-ProcmonFilterRules([byte[]]$Bytes) {
    $stream = [IO.MemoryStream]::new($Bytes)
    $reader = [IO.BinaryReader]::new($stream)
    try {
        if ($reader.ReadByte() -ne 1 -or $reader.ReadUInt32() -ne 4) {
            throw 'Unexpected ProcMon filter header.'
        }
        for ($i = 0; $i -lt 4; $i++) {
            $column = $reader.ReadUInt32()
            $relation = $reader.ReadUInt32()
            $action = $reader.ReadByte()
            $length = $reader.ReadUInt32()
            if ($length -lt 2 -or $length % 2 -ne 0 -or $length -gt $stream.Length - $stream.Position - 8) {
                throw 'Invalid ProcMon filter value length.'
            }
            $value = [Text.Encoding]::Unicode.GetString($reader.ReadBytes($length))
            if (-not $value.EndsWith("`0")) {
                throw 'ProcMon filter value was not null-terminated.'
            }
            # ProcMon can rewrite the numeric representation and reserved field.
            $null = $reader.ReadUInt32()
            $null = $reader.ReadUInt32()
            "$column;${relation};$action;$($value.Substring(0, $value.Length - 1))"
        }
        if ($stream.Position -ne $stream.Length) {
            throw 'Unexpected bytes after the ProcMon filter rules.'
        }
    } finally {
        $reader.Dispose()
    }
}

function Start-Procmon([string[]]$Arguments) {
    $startInfo = [Diagnostics.ProcessStartInfo]::new($procmon)
    foreach ($argument in $Arguments) {
        $startInfo.ArgumentList.Add($argument)
    }
    return [Diagnostics.Process]::Start($startInfo)
}

function Invoke-Procmon([string[]]$Arguments, [int]$TimeoutSeconds) {
    $process = Start-Procmon $Arguments
    try {
        if (-not $process.WaitForExit($TimeoutSeconds * 1000)) {
            Write-Warning "ProcMon $($Arguments[0]) timed out."
            throw "ProcMon $($Arguments[0]) timed out."
        }
        if ($process.ExitCode -ne 0) {
            Write-Warning "ProcMon $($Arguments[0]) exited with code $($process.ExitCode)."
            throw "ProcMon $($Arguments[0]) failed."
        }
    } finally {
        if (-not $process.HasExited) {
            $process.Kill()
            $null = $process.WaitForExit(5000)
        }
        $process.Dispose()
    }
}

function Stop-Procmon($Instance) {
    try {
        if ($Instance.HasExited) {
            Write-Warning "ProcMon exited before termination with code $($Instance.ExitCode)."
            throw 'ProcMon exited before termination.'
        }
        Invoke-Procmon @('/Terminate', '/Quiet') 15
        if (-not $Instance.WaitForExit(15000)) {
            throw 'ProcMon did not exit after its termination command.'
        }
        Write-Host "ProcMon recorder exited with code $($Instance.ExitCode) after /Terminate."
        # A completed recorder can report 1. Verify the persisted filter or reopen
        # the backing file below before treating the termination as successful.
        if ($Instance.ExitCode -notin @(0, 1)) {
            throw 'ProcMon returned an unexpected recorder exit code.'
        }
    } finally {
        if (-not $Instance.HasExited) {
            $Instance.Kill()
            $null = $Instance.WaitForExit(5000)
        }
        $Instance.Dispose()
    }
}

function Read-ElectronTrace($InputPath) {
    Import-Csv -LiteralPath $InputPath | ForEach-Object {
        $path = [regex]::Match($_.Path, '(?i)\\electron-download-|\\electron\\cache(?:\\|$)')
        if (-not $path.Success -or -not $_.'Process Name' -or -not $_.Operation -or -not $_.Result) {
            throw 'Unexpected ProcMon CSV row.'
        }
        # Strip the prefix, which can include a runner username and unrelated directories.
        [pscustomobject][ordered]@{
            'Time of Day' = $_.'Time of Day'
            'Process Name' = $_.'Process Name'
            Operation = $_.Operation
            Result = $_.Result
            Path = $_.Path.Substring($path.Index)
        }
    }
}

$scratch = $null
$capture = $null
$installExit = 1
try {
    $phase = 'preparation'
    try {
        if ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64' -or
            -not $IsWindows -or (Get-Process -Name 'Procmon*' -ErrorAction SilentlyContinue)) {
            throw 'ProcMon requires an x64 Windows runner with no existing ProcMon session.'
        }

        $scratch = Join-Path $env:RUNNER_TEMP "electron-procmon-$([guid]::NewGuid())"
        $null = New-Item -ItemType Directory -Path $scratch
        $zip = Join-Path $scratch 'ProcessMonitor.zip'
        $config = Join-Path $scratch 'electron.pmc'
        $pml = Join-Path $scratch 'capture.pml'
        $csv = Join-Path $scratch 'capture.csv'
        $trace = Join-Path $env:RUNNER_TEMP 'electron-file-trace.csv'
        $procmon = Join-Path $scratch 'Procmon64.exe'
        $expectedFilter = New-ProcmonConfig $config

        $phase = 'download and signature verification'
        Invoke-WebRequest -Uri 'https://download.sysinternals.com/files/ProcessMonitor.zip' -OutFile $zip `
            -ConnectionTimeoutSeconds 15 -OperationTimeoutSeconds 30 -MaximumRetryCount 0
        Expand-Archive -LiteralPath $zip -DestinationPath $scratch
        $signature = Get-AuthenticodeSignature -LiteralPath $procmon
        if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Subject -notmatch '(^|, )CN=Microsoft Corporation(,|$)') {
            throw 'Unexpected ProcMon signature.'
        }

        # First load the exact PMC with capture disabled. ProcMon persists its configuration
        # on exit. Verify the saved settings before allowing any capture, so the persisted
        # defaults are also filtered if the subsequent launch cannot reload the file.
        $phase = 'filter preflight startup'
        $options = @('/AcceptEula', '/Quiet', '/Minimized', '/LoadConfig', $config)
        $preflight = Start-Procmon ($options + @('/NoConnect', '/PagingFile'))
        try {
            $phase = 'filter preflight readiness'
            Invoke-Procmon @('/WaitForIdle') 15
        } finally {
            Stop-Procmon $preflight
        }
        $phase = 'persisted filter verification'
        $saved = Get-ItemProperty -LiteralPath 'HKCU:\Software\Sysinternals\Process Monitor'
        $dropEnabled = $saved.DestructiveFilter -eq 1
        $rulesMatch = $false
        if ($saved.FilterRules -is [byte[]] -and $saved.FilterRules.Length -eq $expectedFilter.Length) {
            $expectedRules = @(Read-ProcmonFilterRules $expectedFilter | Sort-Object)
            $savedRules = @(Read-ProcmonFilterRules $saved.FilterRules | Sort-Object)
            $rulesMatch = ($expectedRules -join "`n") -ieq ($savedRules -join "`n")
        }
        if (-not $dropEnabled -or -not $rulesMatch) {
            Write-Warning "ProcMon persisted filter check failed (drop enabled: $dropEnabled, rule bytes: $($saved.FilterRules.Length), expected: $($expectedFilter.Length), rule match: $rulesMatch)."
            throw 'ProcMon did not persist the requested destructive filter.'
        }

        $phase = 'capture startup'
        $capture = Start-Procmon ($options + @('/BackingFile', $pml))
        Invoke-Procmon @('/WaitForIdle') 15
        if ($capture.HasExited -or -not (Test-Path -LiteralPath $pml -PathType Leaf)) {
            throw 'ProcMon did not start writing its backing file.'
        }
        Write-Host 'ProcMon capture started with the verified Electron file filters.'
    } catch {
        Write-Warning "Electron file trace skipped during ProcMon $phase ($($_.Exception.GetType().Name))."
        if ($capture) {
            try {
                Stop-Procmon $capture
            } catch {
                Write-Warning 'ProcMon did not stop cleanly after startup failed.'
            }
            $capture = $null
        }
    }

    Install-Web2DeskDependencies
    $installExit = $LASTEXITCODE
} finally {
    try {
        if ($capture) {
            Stop-Procmon $capture
            # Reopen the backing file to verify finalization. Check all retained
            # records so the path check also detects a capture filter failure.
            Invoke-Procmon ($options + @('/NoConnect', '/OpenLog', $pml, '/SaveAs', $csv)) 30
            $rows = @(Read-ElectronTrace $csv)
            Write-Host "ProcMon capture stopped and the backing file reopened ($($rows.Count) Electron file events)."
            if ($installExit -ne 0 -and $rows.Count -gt 0) {
                $rows | Export-Csv -LiteralPath $trace
                Add-Content -LiteralPath $env:GITHUB_OUTPUT -Value 'procmon_trace=true'
            }
        }
    } catch {
        Write-Warning "Electron file trace unavailable after ProcMon stop or export ($($_.Exception.GetType().Name))."
    } finally {
        if ($scratch) {
            try {
                Remove-Item -LiteralPath $scratch -Recurse -Force
            } catch {
                Write-Warning 'Could not remove the temporary ProcMon files.'
            }
        }
    }
}
exit $installExit
