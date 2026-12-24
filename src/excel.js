// Spreadsheet package writer. Reuse the Excel styles of the original Korean workbook template.
const crcTab=new Uint32Array(256);
for(let i=0;i<256;i++){let c=i;for(let k=0;k<8;k++)c=c&1?(c>>>1)^0xedb88320:c>>>1;crcTab[i]=c}
const short=(u,i,n)=>{u[i]=n;u[i+1]=n>>>8};
const long=(u,i,n)=>{u[i]=n;u[i+1]=n>>>8;u[i+2]=n>>>16;u[i+3]=n>>>24};
class Package{
  constructor(){this.parts=[];this.index=[];this.total=0;this.offset=0}
  async add(name,text){
    const path=encode.encode(name),cs=new CompressionStream('deflate'),w=cs.writable.getWriter(),zip=new Response(cs.readable).blob();
    let crc=-1,orig=0;
    const write=async s=>{
      const raw=encode.encode(s);
      for(let i=0;i<raw.length;i++)crc=crcTab[(crc^raw[i])&255]^(crc>>>8);
      orig+=raw.length;await w.write(raw)
    };
    if(typeof text==='function')await text(write);else await write(text);
    await w.close();const zlib=await zip,blob=zlib.slice(2,-4);
    if(orig>0xffffffff||this.offset+blob.size>0xffffffff||this.index.length>65532)stop('엑셀 한 파일의 크기 한도를 넘었습니다. HTML 저장을 이용해 주세요.');
    const local=new Uint8Array(30+path.length),idx=new Uint8Array(46+path.length);
    long(local,0,0x04034b50);short(local,4,20);short(local,6,2048);short(local,8,8);
    short(local,12,33);long(local,14,(crc^-1)>>>0);long(local,18,blob.size);long(local,22,orig);short(local,26,path.length);local.set(path,30);
    long(idx,0,0x02014b50);short(idx,4,20);idx.set(local.subarray(4,30),6);long(idx,42,this.offset);idx.set(path,46);
    this.parts.push(local,blob);this.index.push(idx);this.total+=idx.length;this.offset+=local.length+blob.size;
  }
  finish(){
    const end=new Uint8Array(22);long(end,0,0x06054b50);short(end,8,this.index.length);short(end,10,this.index.length);long(end,12,this.total);long(end,16,this.offset);
    return new Blob([...this.parts,...this.index,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
  }
}
const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const mainNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main',docNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rootNS='http://schemas.openxmlformats.org/package/2006/relationships';
const rels=list=>xml+'<Relationships xmlns="'+rootNS+'">'+list.map(([kind,dest],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+docNS+'/'+kind+'" Target="'+dest+'"/>').join('')+'</Relationships>';
function esc(s){
  s=String(s);
  if(!/[&<>"\r\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]|_x[\da-f]{4}_/i.test(s))return s;
  return s.replace(/_x[\da-f]{4}_/ig,v=>'_x005F_'+v.slice(1)).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,v=>'_x'+v.charCodeAt(0).toString(16).padStart(4,'0')+'_').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll('\r','&#13;');
}
function colLetter(n){let name='';while(n>0){n--;name=String.fromCharCode(65+n%26)+name;n=Math.floor(n/26)}return name}
function txtCell(ref,style,value){return '<c r="'+ref+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+esc(value)+'</t></is></c>'}
function numCell(ref,style,value){return '<c r="'+ref+'" s="'+style+'"><v>'+value+'</v></c>'}
function hdr(n,h,body){return '<row r="'+n+'" ht="'+h+'" customHeight="1">'+body+'</row>'}
function labels(arr,row,offset=1){return arr.map((v,i)=>txtCell(colLetter(i+offset)+row,!i?17:i===arr.length-1?19:18,v)).join('')}
function openSheet(range,widths,y,freeze){
  const left=freeze?'B':'A';
  return xml+'<worksheet xmlns="'+mainNS+'" xmlns:r="'+docNS+'"><dimension ref="'+range+'"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane '+(freeze?'xSplit="1" ':'')+'ySplit="'+y+'" topLeftCell="'+left+(y+1)+'" activePane="'+(freeze?'bottomRight':'bottomLeft')+'" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18" customHeight="1"/><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join('')+'</cols><sheetData>';
}
function link(r,name,target,tip){return '<hyperlink ref="'+r+'" location="&apos;'+esc(name)+'&apos;!'+target+'" tooltip="'+esc(tip)+'"/>'}
function closeSheet(links,hasTable=true){return '</sheetData><hyperlinks>'+links+'</hyperlinks>'+(hasTable?'<tableParts count="1"><tablePart r:id="rId1"/></tableParts>':'')+'</worksheet>'}
function tableXml(id,range,cols){
  const name=id===1?'DbCatalog':'Data_Table_'+id;
  return xml+'<table xmlns="'+mainNS+'" id="'+id+'" name="'+name+'" displayName="'+name+'" ref="'+range+'" totalsRowShown="0"><autoFilter ref="'+range+'"/><tableColumns count="'+cols.length+'">'+cols.map((v,i)=>'<tableColumn id="'+(i+1)+'" name="'+esc(v)+'"/>').join('')+'</tableColumns><tableStyleInfo name="TableStyleLight9" showFirstColumn="0" showLastColumn="0" showRowStripes="1" showColumnStripes="0"/></table>';
}
function widthsOf(t){
  return t.cols.map((c,j)=>{
    let w=Math.max(14,c.name.length*1.12+6,Math.min(c.label.length*2+5,55),j===1?t.title.length*2.2+5:j===2?t.name.length*1.2+3:0);
    if(c.cat==='dt')w=Math.max(w,c.db==='date'?16:/\(6\)/.test(c.db)?35:29);
    else if(c.cat==='num')w=Math.max(w,c.max*1.45+4);
    else if(c.cat==='bin')w=Math.max(w,34);
    else w=Math.max(w,Math.min(83,c.max*1.13+5));
    return Math.min(250,Math.ceil(w))
  });
}
function serial(value){
  if(!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d{1,3})?$/.test(value)||value<'1900-03-01')return null;
  const mil=Date.parse(value.replace(' ','T')+'Z');
  return Number.isFinite(mil)?mil/86400000+25569:null;
}
function dataLine(r,row,cols,letters,table){
  let out='<row r="'+r+'">';
  for(let j=0;j<cols.length;j++){
    const v=row[j],c=cols[j],ref=letters[j]+r;
    if(v===null)continue;
    if(typeof v==='number'){out+=numCell(ref,!Number.isInteger(v)?2:c.id?49:45,v);continue}
    if(c.cat==='dt'){const dt=serial(v);if(dt!==null){out+=numCell(ref,v.length>19?47:51,dt);continue}}
    if(v.length>32767)stop(table+'의 '+c.name+' 열에 엑셀 한 셀의 길이 한도(32,767자)를 넘는 값이 있습니다. 전체 내용은 HTML로 저장해 주세요.');
    out+=txtCell(ref,44,v===''?'[빈 문자열]':v)
  }
  return out+'</row>'
}
function splitTables(meta){
  const sheets=[],used=new Set(['목록','history']);
  for(const t of meta.tables){
    if(t.cols.length>16384)stop(t.name+'의 열이 너무 많습니다. HTML로 저장해 주세요.');
    const perSheet=1048573,number=Math.max(1,Math.ceil(t.n/perSheet));
    for(let i=0;i<number;i++){
      const suffix=number===1?'':'_'+(i+1);let n=t.name.slice(0,31-suffix.length)+suffix;
      for(let j=2;used.has(n.toLowerCase());j++){const tail='_'+j;n=t.name.slice(0,31-tail.length)+tail}
      used.add(n.toLowerCase());
      sheets.push({t,name:n,part:i,begin:i*perSheet,end:Math.min(t.n,(i+1)*perSheet),title:t.title+(number===1?'':' ('+(i+1)+'/'+number+')')})
    }
  }
  return sheets;
}
async function excel(meta,blocks,template){
  const pkg=new Package(),sheets=splitTables(meta),names=['목록',...sheets.map(x=>x.name)],last=sheets.length+5;
  let manifest=xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>';
  const partType=(path,kind)=>{manifest+='<Override PartName="/xl/'+path+'" ContentType="application/vnd.openxmlformats-officedocument.'+kind+'+xml"/>'};
  partType('workbook.xml','spreadsheetml.sheet.main');partType('styles.xml','spreadsheetml.styles');partType('theme/theme1.xml','theme');
  await pkg.add('_rels/.rels',rels([['officeDocument','xl/workbook.xml']]));
  await pkg.add('xl/workbook.xml',xml+'<workbook xmlns="'+mainNS+'" xmlns:r="'+docNS+'"><sheets>'+names.map((n,i)=>'<sheet name="'+esc(n)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('')+'</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>');
  await pkg.add('xl/_rels/workbook.xml.rels',rels(names.map((n,i)=>['worksheet','worksheets/sheet'+(i+1)+'.xml']).concat([['styles','styles.xml'],['theme','theme/theme1.xml']])));
  await pkg.add('xl/styles.xml',template.styles);await pkg.add('xl/theme/theme1.xml',template.theme);
  async function put(id,range,columns,content){
    const file='worksheets/sheet'+id+'.xml';partType(file,'spreadsheetml.worksheet');
    await pkg.add('xl/'+file,content);
    if(range){
      const tab='tables/table'+id+'.xml';partType(tab,'spreadsheetml.table');
      await pkg.add('xl/'+tab,tableXml(id,range,columns));
      await pkg.add('xl/worksheets/_rels/sheet'+id+'.xml.rels',rels([['table','../'+tab]]));
    }
  }
  const heads=['순번','표 이름','시트명','행 수','열 수','기본 키'],more=sheets.length>meta.tables.length;
  let catalog=openSheet('A1:G'+last,[3,15,37,36,18,11,46],5,false)+hdr(1,10,'');
  catalog+=hdr(2,30,txtCell('B2',8,'SQL 테이블 목록')+'<c r="C2" s="8"/>'+(more?numCell('D2',9,meta.tables.length):'<c r="D2" s="9"><f>COUNTA(D6:D'+last+')</f><v>'+sheets.length+'</v></c>')+'<c r="E2" s="10"><f>SUM(E6:E'+last+')</f><v>'+meta.rows+'</v></c><c r="F2" s="8"/><c r="G2" s="8"/>');
  catalog+=hdr(3,20,txtCell('B3',12,'원본 파일')+txtCell('C3',11,meta.source));
  catalog+=hdr(4,20,txtCell('B4',12,'원본값 포함')+txtCell('C4',11,'표 이름을 클릭하면 시트로 이동합니다. 빈칸은 NULL, [빈 문자열]은 길이가 0인 값입니다. 이미지는 형식과 크기로 표시합니다.'));
  catalog+=hdr(5,24,labels(heads,5,2));let links='';
  for(let i=0;i<sheets.length;i++){
    const a=sheets[i],t=a.t,r=i+6,styles=i%2?[2,21,20,11]:[22,23,24,25];
    catalog+=hdr(r,21,numCell('B'+r,styles[0],i+1)+txtCell('C'+r,styles[1],a.title)+txtCell('D'+r,styles[1],a.name)+numCell('E'+r,styles[2],a.end-a.begin)+numCell('F'+r,styles[2],t.cols.length)+txtCell('G'+r,styles[3],t.pk.join(', ')||'–'));
    links+=link('C'+r,a.name,'A1',a.title+' 열기')+link('D'+r,a.name,'A1',a.title+' 열기');
  }
  await put(1,'B5:G'+last,heads,catalog+closeSheet(links));
  let completed=0;
  for(let k=0;k<sheets.length;k++){
    const a=sheets[k],t=a.t,n=a.end-a.begin,letters=t.cols.map((c,i)=>colLetter(i+1)),lastCol=letters[letters.length-1],endCell=lastCol+(n+3);
    const cn=t.cols.map(c=>c.name),w=widthsOf(t);
    const report=()=>say('엑셀 파일을 만들고 있습니다',Math.min(99,Math.floor(100*completed/Math.max(1,meta.rows))),completed,a.title);
    report();
    await put(k+2,n?'A3:'+endCell:null,cn,async write=>{
      let h=openSheet('A1:'+endCell,w,3,w.reduce((a,b)=>a+b,0)>138);
      h+=hdr(1,27,letters.map((l,j)=>txtCell(l+1,j===0?37:j===2?39:38,j===0?'목록으로':j===1?a.title:j===2?t.name:j===3&&!n?'데이터 없음':'')).join(''));
      h+=hdr(2,21,t.cols.map((c,j)=>txtCell(letters[j]+2,42,c.label)).join(''));
      h+=hdr(3,24,labels(cn,3));await write(h);
      let offset=0,r=4,bulk='';
      for(let j=0;j<t.chunks.length;j++){
        const to=offset+t.chunks[j];
        if(to>a.begin&&offset<a.end){
          const arr=await unRows(blocks[t.name+'_'+j]);
          for(let i=Math.max(0,a.begin-offset);i<Math.min(arr.length,a.end-offset);i++){
            bulk+=dataLine(r++,arr[i],t.cols,letters,t.name);
            if(bulk.length>350000){await write(bulk);bulk=''}
            completed++;
          }
          report()
        }
        offset=to;
      }
      if(r!==n+4)stop('엑셀 행 수를 확인할 수 없습니다. 다시 시도해 주세요.');
      await write(bulk+closeSheet(link('A1','목록','B2','테이블 목록으로 이동'),!!n));
    })
  }
  await pkg.add('[Content_Types].xml',manifest+'</Types>');
  if(completed!==meta.rows)stop('모든 행을 저장할 수 없습니다. 파일을 확인해 주세요.');
  return pkg.finish()
}
self.onmessage=async({data:d})=>{
  try{
    if(d.task==='read'){const out=await parseFile(d.file);postMessage({kind:'loaded',...out})}
    if(d.task==='excel'){const blob=await excel(d.meta,d.blocks,d.template);postMessage({kind:'saved',blob})}
  }catch(e){
    if(e.unsupported){postMessage({kind:'unsupported',format:e.unsupported});return}
    const fallback=d.task==='read'?'SQL 파일을 읽을 수 없습니다. UTF-8 MySQL 덤프인지 확인해 주세요.':'엑셀 파일을 만들지 못했습니다. 최신 Chrome 또는 Edge에서 다시 시도해 주세요.';
    postMessage({kind:'fail',message:e.message?.startsWith('USER ')?e.message.slice(5):fallback})
  }
};
