# Build Commands Catalog

These community recipes cover sites that need extra [CLI options](API.md).
Site behavior changes over time. When contributing a recipe, include only
the options needed to reproduce the workaround.

Run the commands in a POSIX shell with `web2desk` on your path, or replace
`web2desk` with `npx --yes web2desk@latest`. Save any referenced scripts and
stylesheets in your working directory before building.

## General recipes

### Videos don’t play

Some sites like [HBO Max](https://github.com/nativefier/nativefier/issues/1153) and [Udemy](https://github.com/nativefier/nativefier/issues/1147) host videos using [DRM](https://en.wikipedia.org/wiki/Digital_rights_management).

For those, try passing the [`--widevine`](API.md#widevine) option.

### Settings cached between app rebuilds

Rebuilding an app can leave its settings intact because Web2Desk stores the
profile separately. To test with a fresh profile, quit the app and back up
its profile directory before moving it aside. This also resets sign-ins
and local site data. Look for the app’s folder under the following locations.

| Platform | Profile location |
| --- | --- |
| Linux | `$XDG_CONFIG_HOME` or `~/.config` |
| macOS | `~/Library/Application Support/` |
| Windows | `%APPDATA%` |

### Window size and position

Web2Desk remembers the window size. To try restoring the position as well,
save the following script as `window.js` and [inject it](API.md#inject).

```sh
web2desk https://example.com/ --inject window.js
```

```javascript
function storeWindowPos() {
  window.localStorage.setItem('windowX', window.screenX);
  window.localStorage.setItem('windowY', window.screenY);
}
window.moveTo(window.localStorage.getItem('windowX'), window.localStorage.getItem('windowY'));
setInterval(storeWindowPos, 250);
```

---

## Site-specific recipes

### Google apps

If sign-in or notifications fail in Google Sheets, try the Firefox user
agent. You can also try `safari` for other Google apps.

```sh
web2desk 'https://docs.google.com/spreadsheets' \
  --user-agent firefox
```

### Outlook

```sh
web2desk 'https://outlook.office.com/mail' \
  --internal-urls '.*?(outlook.live.com|outlook.office365.com).*?' \
  --file-download-options '{"saveAs": true}'
```

Web2Desk disables Node integration and webviews for website content. Older
pop-out workarounds that enable them via `--browserwindow-options` have no effect.

### Udemy

```sh
web2desk 'https://www.udemy.com/' \
  --internal-urls '.*?udemy.*?' \
  --file-download-options '{"saveAs": true}' \
  --widevine
```

Note: most videos will work, but to play some DRMed videos you must pass `--widevine` AND [sign the app](https://github.com/nativefier/nativefier/issues/1147#issuecomment-828750362).

### HBO Max

```sh
web2desk 'https://play.hbomax.com/' \
  --widevine \
  --enable-es3-apis \
&& python -m castlabs_evs.vmp sign-pkg 'name_of_the_generated_hbo_app'
```

Note: as for Udemy, `--widevine` + [app signing](https://github.com/nativefier/nativefier/issues/1147#issuecomment-828750362) is necessary.

### WhatsApp

```sh
web2desk 'https://web.whatsapp.com/' \
  --inject whatsapp.js
```

With this `--inject` in `whatsapp.js` (and maybe more, see [#1112](https://github.com/nativefier/nativefier/issues/1112)):

```javascript
if ('serviceWorker' in navigator) {
  caches.keys().then(function (cacheNames) {
    cacheNames.forEach(function (cacheName) {
      caches.delete(cacheName);
    });
  });
}
```

Another option to see WhatsApp or WhatsApp Business more macOS-like (macos only):

```sh
web2desk https://web.whatsapp.com --name 'WhatsApp Business' --counter --darwin-dark-mode-support --title-bar-style hidden --inject whatsappmacos.css
```

with this `whatsappmacos.css` to make the window draggable, and move the user avatar to the right:
```css
header > div:first-child {
    flex: 0 0 auto;
    margin-right: 15px;
}
div#app > div.os-mac > span:first-child {
    position: fixed;
    top: 0;
    z-index: 1000;
    width: 100%;
    height: 59px;
    pointer-events: none;
    -webkit-app-region: drag;
}
```

### Spotify

```sh
web2desk 'https://open.spotify.com/' \
  --widevine \
  --inject spotify.js \
  --inject spotify.css
```

Notes:

- You might have to pass `--user-agent firefox` to circumvent Spotify's detection that your browser isn't a real Chrome. But [maybe not](https://github.com/nativefier/nativefier/issues/1195#issuecomment-855003776).
- [Inject](https://github.com/bjesuiter/web2desk/blob/main/API.md#inject) the following javascript as `spotify.js` to prevent "Unsupported Browser" messages.

```javascript
function dontShowBrowserNoticePage() {
  const browserNotice = document.getElementById('browser-support-notice');
  console.log({ browserNotice });
  if (browserNotice) {
    // When Spotify displays the browser notice, it's not just the notice,
    // but the entire page is focused on not allowing you to proceed.
    // So in this case, we hide the body element (so nothing shows)
    // until our JS deletes the service worker and reload (which will actually load the player)
    document.getElementsByTagName('body')[0].style.display = 'none';
  }
}

function reload() {
  window.location.href = window.location.href;
}

function nukeWorkers() {
  dontShowBrowserNoticePage();
  if ('serviceWorker' in navigator) {
    caches.keys().then(function (cacheNames) {
      cacheNames.forEach(function (cacheName) {
        console.debug('Deleting cache', cacheName);
        caches.delete(cacheName);
      });
    });
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      registrations.forEach((worker) =>
        worker
          .unregister()
          .then((u) => {
            console.debug('Unregistered worker', worker);
            reload();
          })
          .catch((e) =>
            console.error('Unable to unregister worker', error, { worker }),
          ),
      );
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  nukeWorkers();
});

if (document.readyState === 'interactive') {
  nukeWorkers();
}
```

- It is also required to [sign the app](https://github.com/bjesuiter/web2desk/blob/main/API.md#widevine), or many songs will not play.
- To hide all download links (as if you were in the actual app), [inject](https://github.com/bjesuiter/web2desk/blob/main/API.md#inject) the following CSS as `spotify.css`:

```css
a[href='/download'] {
  display: none;
}
```


### Notion

Save the snippets below as `notion.js` and `notion.css` to turn button
placeholders on your Notion page into clickable buttons.

```sh
web2desk 'YOUR_NOTION_PAGE_SHARE_URL' \
  --inject notion.js \
  --inject notion.css
```

`[notionbutton]BUTTON_TEXT|BUTTON_ACTION[/notionbutton]` defines the button
label and action on your page.

```javascript
/* notion.js */

// First, we replace all placeholders in our Notion page to add our interactive buttons to it.
window.onload = 
  setTimeout(function(){
    let htmlCode = document.body.getElementsByTagName("*");
    for (let i = 0; i <= htmlCode.length; i++) {
      if(htmlCode[i] && htmlCode[i].innerHTML){
        let match = htmlCode[i].innerHTML.match(/\[notionbutton\]([\s\S]*?)\[\/notionbutton\]/);
        if (match && typeof match == 'object'){
          let btnarray = match['1'].split("|");
          let btn_text = btnarray[0];
          let btn_action = btnarray[1];
          htmlCode[i].innerHTML = htmlCode[i].innerHTML.replace(match['0'], "<button class=\"btn-notion\" btnaction=\"" + btn_action + "\"  >"+btn_text+"</button>");
        }
      }
    }
    let buttons = document.querySelectorAll(".btn-notion");
    for (let j=0; j <= buttons.length; j++){
      if(buttons[j].hasAttribute("btnaction")){
        buttons[j].onclick = function () { runAction(buttons[j].getAttribute("btnaction")) };
      }
    }
  }, 3000);

// And then we define your action below, according to our needs
function runAction(action) {
    switch(action){
      case '1':
        alert('Nice One!');
        break;
      default:
        alert('Hello World!');
    }
}
```

After that, set your css file as follows:
```css
.notion-topbar{ /* hiding notion's default navigation bar for a more "app" feeling */
  display:none; 
}
.btn-notion{ /* defining some style for our buttons */
  background-color:#FFC300;
  color: #333333;
}
.notion-selectable.notion-page-block.notion-collection-item span{
  pointer-events: auto !important; /* notion prevents clicks on items inside databases. Use this to remove that. */
}
```

### Microsoft Teams

You can get an almost macOS look-alike using this:

```sh
web2desk https://teams.microsoft.com --name 'Microsoft Teams' --counter --darwin-dark-mode-support --title-bar-style hidden --internal-urls "(.*)" --inject teamsapp.css
```
Note that the `--internal-urls` argument is necessary to login.

Inject the following `teamsapp.css` file to hide the download button at the bottom left and the Office 365 apps waffle button at the top left:
```css
get-app-button.ts-sym.app-bar-link {
    display: none;
}
button#ts-waffle-button {
    display: none;
}
```
