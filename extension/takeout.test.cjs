const {test}=require('node:test');
const assert=require('node:assert/strict');
const {archiveLinks,downloadArchive}=require('./takeout.js');
const url='https://takeout-download.usercontent.google.com/download/part-001.zip?j=example';
test('the browser queue deduplicates parts and rejects unsafe or mixed batches before starting',()=>{
  assert.deepEqual(archiveLinks([url,url+'2',url.replace('.zip','.tgz')].join('\n')),[url+'2',url.replace('.zip','.tgz')]);
  for(const invalid of [url.replace('https','http'),url.replace('com/', 'com.attacker.example/'),
    url+'#test',url.replace('download/', 'a/../download/'),url.replace('zip','exe'),
    url.replace('https://','https://user@'),url.repeat(1000),'https://takeout.google.com/manage'])
    assert.throws(()=>archiveLinks(url+'\n'+invalid));
  assert.throws(()=>archiveLinks((url+'\n').repeat(501)));
});
test('only a completed nonempty browser archive advances the queue',async()=>{
  const complete={filename:'part-001.zip',bytesReceived:200,state:'complete',mime:'application/zip'};
  const run=file=>downloadArchive({
    async download(data){assert.deepEqual(data,{url,saveAs:false,conflictAction:'uniquify'});return 7;},
    async search(query){assert.deepEqual(query,{id:7});return [file];}
  },url);
  await run(complete);
  for (const change of [{mime:'text/html'},{state:'interrupted'},{filename:'login.html'},{bytesReceived:0},{finalUrl:'https://accounts.google.com/signin'}])
    await assert.rejects(run({...complete,...change}));
  await assert.rejects(run(undefined));
});
