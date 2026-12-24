const kit=JSON.parse($('kit').textContent);
const activity=$('activity'),picker=$('sqlFile');
let busy=null,dragCount=0;
function startRun(title,file){
  $('workTitle').textContent=title;$('workFile').textContent=file;
  $('stopTask').textContent='취소';$('retry').hidden=true;$('issue').hidden=true;$('workInfo').hidden=false;
  $('workStatus').textContent='준비 중';$('percentage').textContent='';$('progress').removeAttribute('value');
  if(!activity.open)activity.showModal()
}
function endRun(){
  if(busy){busy.terminate();busy=null}
  if(activity.open)activity.close();
}
function failRun(text,file='',retry=true,title=''){
  if(busy){busy.terminate();busy=null}
  $('workTitle').textContent=title||(retry?'파일을 열지 못했습니다':'저장하지 못했습니다');
  $('workInfo').hidden=true;$('workFile').textContent=file;$('issue').textContent=text;
  $('issue').hidden=false;$('retry').hidden=!retry;$('stopTask').textContent='닫기';
  if(!activity.open)activity.showModal();
}
function unsupported(format,file){
  const db=format==='MSSQL'?'MSSQL(SQL Server)':format==='Oracle'?'Oracle':'';
  const message=db?db+' 덤프는 이 뷰어에서 열 수 없습니다. ':'';
  failRun(message+'UTF-8로 저장한 MySQL 또는 MariaDB의 .sql 파일을 선택해 주세요.',file,true,'지원하지 않는 형식입니다.');
}
function deliver(blob,ext){
  const a=make('a'),url=URL.createObjectURL(blob);
  a.href=url;a.download=meta.source.replace(/\.sql$/i,'').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,108)+'_테이블_원본값.'+ext;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
function useData(obj){
  ++version;clearTimeout(debounce);
  if(det.open)det.close();if($('help').open)$('help').close();
  $('fields').replaceChildren();$('detailTitle').textContent='';$('detailNum').textContent='';
  document.getSelection()?.removeAllRanges();
  meta=obj.meta;tables=meta.tables;blocks=obj.blocks;pics=obj.images;
  $('source').textContent=meta.source;$('source').title=meta.source;$('dbsize').textContent=fmt(tables.length)+'개 테이블 · '+fmt(meta.rows)+'행';
  lookup.value='';$('nonempty').checked=false;$('size').value='50';menu(false);document.body.classList.remove('waiting');
  nav();$('tables').scrollTop=0;openTable(tables.find(x=>x.n)||tables[0]);
}
function runJob(job){
  if(busy)return;
  const input=job.task==='read',name=input?job.file.name:meta.source;
  startRun(input?'SQL 파일을 읽고 있습니다':'엑셀 파일을 만들고 있습니다',name);
  let url;
  try{
    url=URL.createObjectURL(new Blob([kit.worker],{type:'text/javascript'}));
    const worker=busy=new Worker(url);
    worker.onmessage=({data:d})=>{
      if(worker!==busy)return;
      if(d.kind==='progress'){
        $('workTitle').textContent=d.stage;$('progress').value=d.pct;$('percentage').textContent=d.pct+'%';
        $('workStatus').textContent=(d.label?d.label+' · ':'')+fmt(d.rows)+'행';return
      }
      if(d.kind==='unsupported'){unsupported(d.format,name);return}
      if(d.kind==='fail'){failRun(d.message,name,input);return}
      endRun();
      if(d.kind==='loaded')useData(d);
      if(d.kind==='saved')deliver(d.blob,'xlsx');
    };
    worker.onerror=()=>{if(worker===busy)failRun('파일 처리 중 오류가 발생했습니다. 최신 Chrome이나 Edge에서 다시 열어 주세요.',name,input)};
    worker.postMessage(job)
  }catch{failRun('현재 브라우저에서 변환 기능을 사용할 수 없습니다. 파일을 Chrome 또는 Edge에서 열어 주세요.',name,input)}
  finally{if(url)URL.revokeObjectURL(url)}
}
function openFiles(files){
  if(busy||!files?.length)return;
  if(files.length!==1){failRun('SQL 파일을 한 번에 하나씩 선택해 주세요.');return}
  const f=files[0];
  if(/\.(?:dmp|dpdump|expdp|sqlplus|pks|pkb|pls)(?:\.(?:gz|zip))?$/i.test(f.name)){unsupported('Oracle',f.name);return}
  if(/\.(?:bak|trn|mdf|ndf|ldf|bacpac|dacpac|tsql)(?:\.(?:gz|zip))?$/i.test(f.name)){unsupported('MSSQL',f.name);return}
  if(/\.(?:dump|bkp|exp|ora|dbf)$/i.test(f.name)){unsupported('other',f.name);return}
  if(!/\.sql$/i.test(f.name)){failRun('확장자가 .sql인 덤프 파일을 선택해 주세요. 압축 파일이라면 먼저 압축을 풀어 주세요.',f.name);return}
  if(!globalThis.CompressionStream||!globalThis.DecompressionStream||!globalThis.Worker){
    failRun('최신 Chrome 또는 Edge에서 이 HTML 파일을 열어 주세요.',f.name);return;
  }
  runJob({task:'read',file:f})
}
function saveView(){
  if(!meta.rows&&!tables.length)return;
  const tag='\x3cscript ',end='\x3c/script>\n';
  const parts=[kit.prefix,tag+'id="catalog" type="application/json">',JSON.stringify(meta).replaceAll('<','\\u003c'),end];
  for(const [key,val] of Object.entries(blocks))parts.push(tag+'type="application/octet-stream" id="part_'+key+'">',val,end);
  for(const [key,val] of Object.entries(pics))parts.push(tag+'type="application/octet-stream" id="img_'+key+'">',val,end);
  parts.push(kit.suffix);
  deliver(new Blob(parts,{type:'text/html;charset=UTF-8'}),'html')
}
picker.onchange=()=>{const files=Array.from(picker.files);picker.value='';openFiles(files)};
const choose=()=>{if(!busy)picker.click()};
$('demo').onclick=()=>openFiles([new File([kit.example],'sample.sql',{type:'text/plain'})]);
$('dropzone').onclick=choose;$('switchFile').onclick=choose;
$('stopTask').onclick=endRun;activity.oncancel=e=>{e.preventDefault();endRun()};
$('retry').onclick=()=>{endRun();choose()};
$('saveXlsx').onclick=()=>runJob({task:'excel',meta,blocks,template:kit.excel});$('saveHtml').onclick=saveView;
function isFile(e){return e.dataTransfer?.types?.includes('Files')}
function hideDrag(){dragCount=0;$('dragmask').hidden=true}
window.addEventListener('dragenter',e=>{if(isFile(e)){e.preventDefault();if(!busy&&!activity.open){dragCount++;$('dragmask').hidden=false}}});
window.addEventListener('dragover',e=>{if(isFile(e)){e.preventDefault();e.dataTransfer.dropEffect=busy?'none':'copy'}});
window.addEventListener('dragleave',e=>{if(dragCount&&--dragCount===0)hideDrag()});
window.addEventListener('drop',e=>{
  e.preventDefault();hideDrag();if(!isFile(e)||busy)return;
  if(det.open)det.close();if($('help').open)$('help').close();if(activity.open)activity.close();
  openFiles(Array.from(e.dataTransfer.files));
});
window.addEventListener('dragend',hideDrag);
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='o'){e.preventDefault();if(!busy)choose()}
});
