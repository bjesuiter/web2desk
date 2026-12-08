$ErrorActionPreference = 'Stop'

function Write-CacheMetadata($Item, $Label) {
    "$Label attributes=$($Item.Attributes) modifiedUtc=$($Item.LastWriteTimeUtc.ToString('o'))"
    if (-not $Item.PSIsContainer) {
        "$Label bytes=$($Item.Length)"
    }
    if ($Item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        "$Label acl=skipped (reparse point)"
        return
    }

    try {
        $acl = Get-Acl -LiteralPath $Item.FullName -ErrorAction Stop
        $sections = [Security.AccessControl.AccessControlSections]'Owner, Group, Access'
        $sddl = $acl.GetSecurityDescriptorSddlForm($sections)
        if ($sddl.Length -gt 2048) {
            $sddl = $sddl.Substring(0, 2048) + ' (truncated)'
        }
        "$Label acl=$sddl"
    } catch {
        "$Label acl=unavailable ($($_.Exception.GetType().Name))"
    }
}

$cacheRoot = $env:electron_config_cache
$source = 'electron_config_cache'
if (-not $cacheRoot) {
    $localAppData = $env:LOCALAPPDATA
    if (-not $localAppData) {
        $localAppData = Join-Path $HOME 'AppData/Local'
    }
    $cacheRoot = Join-Path $localAppData 'electron/Cache'
    $source = 'default'
}

# Report only relative, recognized Electron cache names and omit raw error text.
& {
    "cache source=$source"
    'Sampling up to 8 cache entries and up to 4 entries per Electron download directory.'
    try {
        $parent = Split-Path -LiteralPath $cacheRoot
        if (-not $parent) {
            $parent = '.'
        }
        Write-CacheMetadata (Get-Item -LiteralPath $parent -Force) 'parent'
    } catch [System.Management.Automation.ItemNotFoundException] {
        'parent status=missing'
    } catch {
        "parent status=unavailable ($($_.Exception.GetType().Name))"
    }

    try {
        $cache = Get-Item -LiteralPath $cacheRoot -Force
        Write-CacheMetadata $cache 'cache'
        if (-not $cache.PSIsContainer -or ($cache.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            return
        }

        Get-ChildItem -LiteralPath $cache.FullName -Force |
            Select-Object -First 8 |
            ForEach-Object {
                $entry = $_
                if (-not $entry.PSIsContainer -or $entry.Name -notmatch '^[a-f0-9]{64}$') {
                    Write-CacheMetadata $entry 'cache/<other>'
                    return
                }

                $label = "cache/$($entry.Name)"
                Write-CacheMetadata $entry $label
                if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) {
                    return
                }

                try {
                    Get-ChildItem -LiteralPath $entry.FullName -Force |
                        Select-Object -First 4 |
                        ForEach-Object {
                            $name = '<other>'
                            if ($_.Name -match '^(electron-v[0-9]+\.[0-9]+\.[0-9]+-win32-(x64|arm64|ia32)\.zip|SHASUMS256\.txt)$') {
                                $name = $_.Name
                            }
                            Write-CacheMetadata $_ "$label/$name"
                        }
                } catch {
                    "$label contents=unavailable ($($_.Exception.GetType().Name))"
                }
            }
    } catch [System.Management.Automation.ItemNotFoundException] {
        'cache status=missing'
    } catch {
        "cache status=unavailable ($($_.Exception.GetType().Name))"
    }
} | Set-Content -LiteralPath (Join-Path $env:RUNNER_TEMP 'electron-cache-diagnostics.txt') -Encoding utf8
