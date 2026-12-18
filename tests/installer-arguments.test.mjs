import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));

test('installer launch reads real child results and preserves spaced owner paths', {skip:process.platform !== 'win32',timeout:120000}, async t => {
  const cache = path.join(process.env.LOCALAPPDATA, 'electron-builder', 'Cache', 'nsis-3.0.4.1');
  const dirs = await fs.readdir(cache, {withFileTypes:true}).catch(() => []);
  let compiler;
  for (const entry of dirs.filter(entry=>entry.isDirectory())) {
    const candidate = path.join(cache,entry.name,'Bin','makensis.exe');
    if (await fs.access(candidate).then(()=>true,()=>false)) { compiler=candidate; break; }
  }
  if (!compiler) {
    assert.notEqual(process.env.UDM_REQUIRE_NSIS,'1','packaging must provide the NSIS compiler for this regression');
    t.skip('Requires the NSIS compiler downloaded by npm run dist; run again after packaging.'); return;
  }
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(),'udm-installer-arguments-'));
  t.after(()=>fs.rm(temporary,{recursive:true,force:true}));
  const executable = path.join(temporary,'arguments.exe');
  await run(compiler,['/V2',`/DOUTPUT_FILE=${executable}`,path.join(root,'tests','fixtures','installer-arguments.nsi')],{windowsHide:true,timeout:10000});
  const source = await fs.readFile(path.join(root,'build','installer.nsh'),'utf8');
  const commands = [...source.matchAll(/!insertmacro UdmShellExecResult "runas"[^\r\n]*'([^']+)' \$0 \$1/g)].map(match=>match[1]);
  assert.equal(commands.length,2,'exercise both install and uninstall commands');
  for (const command of commands) {
    const raw = command.replaceAll('$browserFlags','/chrome /edge ').replaceAll('$\\"','"').replaceAll('$INSTDIR','C:\\Program Files\\UDM');
    await run(executable,[raw],{windowsVerbatimArguments:true,windowsHide:true,timeout:5000});
  }
  // Compile the production logic against a unique HKCU test subtree. No
  // browser paths, elevation, or machine settings are used in this test.
  if (process.env.GITHUB_ACTIONS==='true' && process.env.RUNNER_ENVIRONMENT==='github-hosted') {
    const prefix='Software\\UDMFixture'+process.pid;
    const original=await fs.readFile(path.join(root,'build','browser-setup-helper.nsi'),'utf8');
    const isolated=original.replaceAll('HKLM','HKCU').replaceAll('Software\\',prefix+'\\')
      .replace('RequestExecutionLevel admin','RequestExecutionLevel user');
    assert.doesNotMatch(isolated,/HKLM|Software\\(?:Google|Microsoft|Policies|UDM\\)/);
    const program=path.join(temporary,'registration.exe');
    const fixture=path.join(temporary,'registration.nsi');
    await fs.writeFile(fixture,isolated);
    await run(compiler,['/V2','/DOUTPUT_FILE='+program,fixture],{windowsHide:true});
    const key='HKCU\\'+prefix;
    const id='lpkacmofednpbgfiogbkbiifknnljiob';
    const check=async browser=>(await run('reg.exe',['query',key+'\\'+browser+'\\Extensions\\'+id,'/v','update_url','/reg:32'])).stdout;
    const invoke=flags=>run(program,[flags+' /owner="C:\\Program Files\\UDM"'],{windowsVerbatimArguments:true,timeout:10000});
    try {
      await invoke('/chrome');
      assert.match(await check('Google\\Chrome'),/clients2\.google\.com/);
      await assert.rejects(check('Microsoft\\Edge'));
      await invoke('/chrome /edge');
      assert.match(await check('Microsoft\\Edge'),/clients2\.google\.com/);
      await assert.rejects(run('reg.exe',['query',key+'\\Policies','/reg:64']));
      await invoke('/remove');
      await assert.rejects(check('Google\\Chrome'));
      await assert.rejects(check('Microsoft\\Edge'));
    } finally {
      await run('reg.exe',['delete',key,'/f','/reg:32']).catch(()=>{});
    }
  }
  const launcher = path.join(temporary,'launcher.exe');
  async function launch(child, args, legacy = false) {
    await run(compiler,['/V2',`/DOUTPUT_FILE=${launcher}`,`/DPROJECT_ROOT=${root}`,`/DCHILD_FILE=${child}`,`/DCHILD_ARGUMENTS=${args}`,...(legacy?['/DLEGACY_LAUNCH']:[]),path.join(root,'tests','fixtures','installer-launch.nsi')],{windowsHide:true,timeout:10000});
    return run(launcher,[],{windowsHide:true,timeout:15000});
  }
  // Exercise the production ShellExecuteEx/wait/GetExitCodeProcess macro.
  // "open" avoids elevation in tests; production uses the same code with "runas".
  await launch(executable,'/owner=$\\"C:\\Program Files\\UDM$\\"');
  await assert.rejects(launch(executable,'/owner=invalid'),error=>error.code===2);
  await assert.rejects(launch(path.join(temporary,'missing.exe'),''),error=>error.code===99);
  // The previous launch instruction leaves $0 untouched even on success.
  await assert.rejects(launch(executable,'/owner=$\\"C:\\Program Files\\UDM$\\"',true),error=>error.code===0x00070FD8);
  // Prove the regression harness rejects the exact original quoting defect.
  await assert.rejects(run(executable,['"/owner=C:\\Program Files\\UDM"'],{windowsVerbatimArguments:true,windowsHide:true,timeout:5000}),error=>error.code===2);
});

// Only use a disposable hosted Windows runner. /S skips the optional browser
// registration page and helper. Developer machines never install the package.
if (process.platform==='win32' && process.env.GITHUB_ACTIONS==='true' &&
    process.env.RUNNER_ENVIRONMENT==='github-hosted' && process.env.UDM_REQUIRE_NSIS==='1') {
  test('fresh user install and Chromium submission contain the same extension', {timeout:180000},async t=>{
    const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'udm-package-'));
    const install=path.join(tmp,'Clean profile','UDM');
    const setup=path.join(root,'release','UDM-Setup.exe');
    const installed=path.join(install,'resources','browser','extension');
    const unpacked=path.join(tmp,'submission');
    const source=path.join(root,'extension');
    const manifest=JSON.parse(await fs.readFile(path.join(source,'manifest.json'),'utf8'));
    // NSIS requires an unquoted destination as the final argument.
    await run(setup,['/S','/D='+install],{windowsVerbatimArguments:true,windowsHide:true,timeout:90000});
    await fs.access(path.join(install,'UDM.exe'));
    t.after(async()=>{
      const uninstaller=path.join(install,'Uninstall UDM.exe');
      await run(uninstaller,['/S'],{windowsHide:true,timeout:45000});
    });
    await run('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(root,'integration','package-extension.ps1')],{windowsHide:true,timeout:30000});
    const zip=path.join(root,'release-extension','UDM-Extension-'+manifest.version+'.zip');
    await fs.mkdir(unpacked);
    await run('tar.exe',['-xf',zip,'-C',unpacked],{windowsHide:true,timeout:15000});
    const files=async dir=>(await fs.readdir(dir,{recursive:true,withFileTypes:true}))
      .filter(e=>e.isFile()).map(e=>path.relative(dir,path.join(e.parentPath,e.name))).sort();
    const expected=(await files(source)).filter(name=>!name.endsWith('.test.cjs') && name!=='manifest.firefox.json');
    assert.deepEqual(await files(unpacked),expected);
    for (const name of expected) {
      const original=await fs.readFile(path.join(source,name));
      assert.deepEqual(await fs.readFile(path.join(installed,name)),original,name);
      assert.deepEqual(await fs.readFile(path.join(unpacked,name)),original,name);
    }
    if (process.env.UDM_BROWSER_TEST==='1') {
      const {checkInstalledBrowser}=await import('./windows-browser.mjs');
      await checkInstalledBrowser(tmp,install);
    }
  });
}
