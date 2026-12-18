// Assemble a flat, explicit allow-list. Do not publish the release directory.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {version} = require('../package.json');
const yaml = require('js-yaml');
const hash = (file,algorithm='sha256',encoding='hex')=>crypto.createHash(algorithm).update(fs.readFileSync(file)).digest(encoding);
assert.equal(require('../extension/manifest.json').version,version);
const setup='UDM-Setup.exe';
const wrapper='ffmpeg-static-5.3.0.tgz';
const ext='UDM-Extension-'+version+'.zip';
const media='UDM-Media-Source.tar';
const files=[setup,setup+'.blockmap',ext,media,wrapper,'THIRD-PARTY.md','LICENSE'];
const output='publication';
fs.mkdirSync(output);
const installed='release/win-unpacked/resources/app.asar.unpacked/node_modules/ffmpeg-static/ffmpeg.exe';
assert.equal(hash(installed),hash('release-media/ffmpeg.exe'));
assert.equal(fs.existsSync('release/win-unpacked/resources/tools/yt-dlp.exe'),false);
const expected=require('../package-lock.json').packages['node_modules/ffmpeg-static'].integrity;
assert.equal('sha512-'+hash(wrapper,'sha512','base64'),expected);
for (const name of files) {
  const dir=name===ext?'release-extension':name===media?'release-media':name.startsWith(setup)?'release':'.';
  const src=path.join(dir,name);
  assert.ok(fs.statSync(src).size>0);
  fs.copyFileSync(src,path.join(output,name),fs.constants.COPYFILE_EXCL);
}
const target=path.join(output,setup);
const sha512=hash(target,'sha512','base64');
const manifest={version,files:[{url:setup,sha512,size:fs.statSync(target).size}],path:setup,sha512,releaseDate:new Date().toISOString()};
fs.writeFileSync(path.join(output,'latest.yml'),yaml.dump(manifest));
files.push('latest.yml');
const checks=files.map(name=>hash(path.join(output,name))+'  '+name).join('\n')+'\n';
fs.writeFileSync(path.join(output,'SHA256SUMS.txt'),checks);
console.log(checks);
