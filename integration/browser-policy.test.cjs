const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {EXTENSION_ID} = require('../desktop/extension-store.cjs');
const read = name => fs.readFileSync(path.join(__dirname,'..','build',name),'utf8');
const helper = read('browser-setup-helper.nsi');
const wizard = read('installer.nsh');

test('offer only detected browsers with an opt-out and skip unattended updates', () => {
  assert.match(wizard,/NSD_Check/);
  for (const exe of ['chrome.exe','msedge.exe','brave.exe']) {
    assert.ok(wizard.includes(exe));
  }
  assert.match(wizard,/FileExists.*LOCALAPPDATA/);
  assert.match(wizard,/FileExists.*PROGRAMFILES64/);
  assert.match(wizard,/FileExists.*PROGRAMFILES32/);
  assert.match(wizard,/Silent\}[\s\S]*?Abort/);
  assert.match(wizard,/--updated" \$1[\s\S]*?Abort/);
  assert.match(wizard,/AndIf\} \$browserFlags != ""/);
  assert.ok(wizard.includes('--skip-browser-setup'));
});

test('register the published ID via the store without writing a browser policy', () => {
  assert.ok(helper.includes(EXTENSION_ID));
  assert.ok(helper.includes('https://clients2.google.com/service/update2/crx'));
  assert.match(helper,/SetRegView 32/);
  assert.match(helper,/\/chrome" \$3\s+\$\{IfNot\} \$\{Errors\}\s+!insertmacro registerBrowser "Software\\Google\\Chrome\\Extensions"/);
  assert.match(helper,/\/edge" \$3\s+\$\{IfNot\} \$\{Errors\}\s+!insertmacro registerBrowser "Software\\Microsoft\\Edge\\Extensions"/);
  for (const line of helper.split('\n').filter(s=>/WriteReg/.test(s))) {
    assert.match(line,/^ *WriteReg(?:Str|DWORD) HKLM "\$\{(?:ROOT|OWNERS)\}/);
  }
});

test('legacy cleanup requires a matching UDM registration and policy value', () => {
  assert.match(helper,/ReadRegDWORD \$5 .*OWNERS.*owner/);
  assert.match(helper,/If\} \$5 == 1\s+!insertmacro cleanLegacySetup/);
  assert.match(helper,/If\} \$4 == "\$\{EXTENSION_ID\};\$\{UPDATE_URL\}"\s+DeleteRegValue HKLM "\$\{KEY\}" "UDM"/);
  assert.match(helper,/If\} \$1 == 1\s+\$\{AndIf\} \$2 == "\$\{UPDATE_URL\}"/);
});
