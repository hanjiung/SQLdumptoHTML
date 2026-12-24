'use strict';
const utf=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const plain=new TextDecoder('windows-1252');
const encode=new TextEncoder();
function say(stage,pct,rows,label){postMessage({kind:'progress',stage,pct,rows,label})}
function stop(message){throw new Error('USER '+message)}
function b64(bytes){
  if(bytes.toBase64)return bytes.toBase64();
  const x=[];for(let k=0;k<bytes.length;k+=24576)x.push(String.fromCharCode(...bytes.subarray(k,k+24576)));return btoa(x.join(''));
}
function unb64(b){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(b);
  const raw=atob(b),out=new Uint8Array(raw.length);for(let j=0;j<raw.length;j++)out[j]=raw.charCodeAt(j);return out;
}
async function zipRows(rows){
  const stream=new Blob([JSON.stringify(rows)]).stream().pipeThrough(new CompressionStream('gzip'));
  return b64(new Uint8Array(await new Response(stream).arrayBuffer()));
}
async function unRows(p){
  return JSON.parse(await new Response(new Blob([unb64(p)]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
const blank=b=>b===32||b===10||b===9||b===13||b===12;
const alpha=(b)=>b>=65&&b<=90||b>=97&&b<=122||b===95;
const trimName=x=>x.trim().replace(/^\x60|\x60$/g,'');
const dbName='(?:\x60?[A-Za-z0-9_$]+\x60?\\s*\\.\\s*)?\x60?([A-Za-z0-9_$]+)\x60?';
const createRe=new RegExp('^CREATE\\s+(?:TEMPORARY\\s+)?TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?'+dbName+'\\s*\\(','i');
const insertRe=new RegExp('^(?:INSERT(?:\\s+IGNORE)?|REPLACE)\\s+INTO\\s+'+dbName+'\\s*(?:\\(([^()]*)\\)\\s*)?VALUES?\\s*\\(','i');
function columnDefs(statement,offset){
  let depth=1,start=offset,quote='',arr=[];
  for(let i=start;i<statement.length;i++){
    const c=statement[i];
    if(quote){if(c==='\\')++i;else if(c===quote)quote='';continue}
    if(c==="'"||c==='"'||c==='\x60'){quote=c;continue}
    if(c==='(')depth++;if(c===')')depth--;
    if(!depth||c===','&&depth===1){arr.push(statement.slice(start,i).trim());start=i+1;if(!depth)return {defs:arr,tail:statement.slice(i+1)}}
  }
  stop('CREATE TABLE의 열 정의가 끝나지 않았습니다. 파일이 온전한지 확인해 주세요.');
}
function cat(kind){
  if(/^(?:(?:tiny|small|medium|big)?int|integer|decimal|numeric|float|double|real|year|bool|boolean)$/i.test(kind))return 'num';
  if(/^(?:date|datetime|timestamp)$/i.test(kind))return 'dt';
  if(/^(?:(?:tiny|medium|long)?blob|binary|varbinary)$/i.test(kind))return 'bin';
  return 'str';
}
// Read real COMMENT clauses, ignoring words inside quoted defaults and enum values.
function commentOf(text){
  let i=0;
  while(i<text.length){
    const ch=text[i];
    if(ch==="'"||ch==='"'||ch==='\x60'){
      i++;while(i<text.length){const c=text[i++];if(c==='\\')i++;else if(c===ch){if(text[i]===ch)i++;else break}}
    }else if(ch==='/'&&text[i+1]==='*'){
      const end=text.indexOf('*/',i+2);if(end<0)return '';i=end+2;
    }else if((ch==='c'||ch==='C')&&(!i||/\s/.test(text[i-1]))){
      const m=/^COMMENT\s*=?\s*(['"])/i.exec(text.slice(i));
      if(!m){i++;continue}
      const b=encode.encode(text.slice(i+m[0].length-1));
      const value=utf.decode(decodeQuote(b,0,b[0])[0]);
      return value.replace(/[\x00-\x1f\s]+/g,' ').trim();
    }else i++;
  }
  return '';
}
function shortLabel(comment,original,len){
  if(!comment)return original;
  const chars=Array.from(comment);
  return chars.length>len?chars.slice(0,len-1).join('')+'…':comment
}
function describe(sql,m){
  const table=m[1],{defs,tail}=columnDefs(sql,m[0].length);
  let cols=[],pk=[],refs=[];
  for(const line of defs){
    if(/^PRIMARY\s+KEY\b/i.test(line)){
      const key=line.match(/\(([^)]+)\)/);if(key)pk=key[1].split(',').map(trimName);continue
    }
    if(/^(?:CONSTRAINT|FOREIGN\s+KEY)/i.test(line)){
      const ref=line.match(/FOREIGN\s+KEY\s*\(\s*\x60?([\w$]+)\x60?\s*\)\s*REFERENCES\s+\x60?([\w$]+)\x60?\s*\(\s*\x60?([\w$]+)\x60?\s*\)/i);
      if(ref)refs.push(ref);continue
    }
    if(/^(?:UNIQUE|KEY|INDEX|CHECK|FULLTEXT|SPATIAL)\b/i.test(line))continue;
    const p=line.match(/^\x60?([A-Za-z0-9_$]+)\x60?\s+([a-zA-Z0-9_]+)(\s*\([\d\s,]+\))?(\s+unsigned)?/i);
    if(!p)stop(table+' 테이블의 열 정의를 읽을 수 없습니다. MySQL 또는 MariaDB 덤프인지 확인해 주세요.');
    const name=p[1],db=(p[2]+(p[3]||'')+(p[4]||'')).toLowerCase().replace(/\s+/g,' ');
    const req=line.slice(p[0].length).split(/\bCOMMENT\b/i)[0];
    if(/\bPRIMARY\s+KEY\b/i.test(req))pk.push(name);
    const comment=commentOf(line.slice(p[0].length));
    const label=shortLabel(comment,name,24);
    cols.push({name,label,comment,db,cat:cat(p[2]),required:/\bNOT\s+NULL\b/i.test(req),id:name==='id'||name.endsWith('_id'),max:0,nulls:0});
  }
  if(!cols.length)stop(table+' 테이블의 열이 비어 있습니다.');
  for(const c of cols){
    const r=refs.find(r=>r[1]===c.name);
    if(r)c.ref=r[2]+'.'+r[3];if(pk.includes(c.name))c.required=true;
  }
  return {name:table,title:shortLabel(commentOf(tail),table,30),group:'테이블',pk,cols,n:0,chunks:[]};
}
function decodeQuote(buf,i,q){
  const start=++i;let from=start,pieces=null,n=0;
  while(i<buf.length){
    let b=buf[i++];
    if(b===q&&buf[i]!==q){
      const tail=buf.subarray(from,i-1);if(!pieces)return [tail,i];
      if(n+tail.length>pieces.length){const p=new Uint8Array(n+tail.length);p.set(pieces.subarray(0,n));pieces=p;}
      pieces.set(tail,n);return [pieces.subarray(0,n+tail.length),i];
    }
    if(b===92||b===q){
      if(!pieces)pieces=new Uint8Array(Math.min(256,buf.length-start));
      const len=i-1-from;
      if(n+len+2>pieces.length){const p=new Uint8Array(Math.min(buf.length-start,Math.max(pieces.length*2,n+len+128)));p.set(pieces);pieces=p}
      pieces.set(buf.subarray(from,i-1),n);n+=len;
      let v=buf[i++];
      if(b===92){
        switch(v){
          case 48:v=0;break;case 98:v=8;break;case 110:v=10;break;case 114:v=13;break;
          case 116:v=9;break;case 90:v=26;break;case 95:case 37:pieces[n++]=92;break
        }
      }
      pieces[n++]=v;from=i;
    }
  }
  stop('문자열의 끝을 찾을 수 없습니다. 덤프가 중간에 잘렸는지 확인해 주세요.');
}
function unhex(b){
  if(b.length%2)stop('바이너리 값의 길이가 올바르지 않습니다.');
  const out=new Uint8Array(b.length/2);
  const hex=x=>x>=48&&x<=57?x-48:x>=65&&x<=70?x-55:x>=97&&x<=102?x-87:-1;
  for(let p=0;p<b.length;p+=2){const a=hex(b[p]),c=hex(b[p+1]);if(a<0||c<0)stop('잘못된 16진수 값입니다.');out[p/2]=(a<<4)|c}
  return out;
}
function parseNumber(s){
  if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s))return s;
  if(s.replace(/[eE].*/,'').replace(/[-+.]/g,'').replace(/^0+/,'').length>15)return s;
  const n=Number(s);return Number.isFinite(n)?n:s;
}
async function previewImage(bytes,t,column,meta,images){
  const size=bytes.length.toLocaleString('ko-KR')+' B',bad='바이너리 · '+size;
  if(bytes.length>33554432)return bad;
  const png=bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[12]===73&&bytes[13]===72&&bytes[14]===68&&bytes[15]===82;
  const jpg=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
  const webp=plain.decode(bytes.subarray(0,4))==='RIFF'&&plain.decode(bytes.subarray(8,12))==='WEBP';
  if(!(png||jpg||webp))return bad;
  const mime=png?'image/png':jpg?'image/jpeg':'image/webp';
  if(png&&bytes.length>=24){
    const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);if(v.getUint32(16)*v.getUint32(20)>32000000)return bad;
  }
  try{
    const im=await createImageBitmap(new Blob([bytes],{type:mime}));const pixels=im.width*im.height;im.close();
    if(!pixels||pixels>32000000)return bad;
    const id=meta.images.length;
    images[String(id)]=b64(bytes);meta.images.push(id);
    (t.previews??={})[t.n+'_'+column]=[id,mime];
    return mime.slice(6).toUpperCase()+' · '+size;
  }catch{return bad}
}
function inferTable(name,m,bytes){
  let names;
  if(m[2]){
    names=m[2].split(',').map(trimName);
    if(names.some(x=>!/^[\w$]+$/.test(x))||new Set(names).size!==names.length)stop('INSERT 열 이름을 확인해 주세요.');
  }else{
    let count=1,i=m[0].length;
    while(i<bytes.length){
      const v=bytes[i];
      if(v===39||v===34){i=decodeQuote(bytes,i,v)[1];continue}
      if(v===41)break;
      if(v===44)count++;
      if(count>16384)stop('열이 너무 많습니다. 테이블 정의를 확인해 주세요.');
      i++;
    }
    names=Array.from({length:count},(_,j)=>'column_'+(j+1))
  }
  const cols=names.map(n=>({name:n,label:n,db:'미지정',id:false,cat:'str',required:false,max:0,nulls:0}));
  return {name,title:name,group:'테이블',pk:[],cols,n:0,chunks:[],inferred:true};
}
async function parseFile(file){
  const mapped=new Map();
  const meta={tables:[],rows:0,images:[],source:file.name},blocks=Object.create(null),images=Object.create(null);
  let cur=null,rows=[],rowBytes=0,read=0,at=0,last=0;
  async function flush(){
    if(!rows.length)return;
    const key=cur.name+'_'+cur.chunks.length;
    blocks[key]=await zipRows(rows);cur.chunks.push(rows.length);rows=[];rowBytes=0;
  }
  function report(force=false){
    const now=performance.now();if(force||now-last>90){last=now;say('표를 읽고 있습니다',Math.min(99,Math.floor(at/Math.max(1,file.size)*100)),meta.rows,cur?.title||'')}
  }
  async function insert(b,m){
    const name=m[1];let t=mapped.get(name);
    if(!t){
      t=inferTable(name,m,b);
      mapped.set(name,t);
    }
    if(t!==cur){await flush();cur=t}
    const cols=t.cols,map=m[2]?m[2].split(',').map(v=>cols.findIndex(c=>c.name===trimName(v))):null;
    if(map&&(map.length!==cols.length||map.includes(-1)||new Set(map).size!==cols.length))stop(name+' 테이블의 INSERT 열 목록이 열 정의와 다릅니다.');
    const ncol=cols.length;let i=m[0].length-1;
    const fail=()=>stop(name+' 테이블의 '+(t.n+1).toLocaleString('ko-KR')+'번째 행에서 열 개수나 값 형식이 맞지 않습니다.');
    while(i<b.length){
      if(b[i++]!==40)fail();
      const begin=i,row=new Array(ncol);
      for(let j=0;j<ncol;j++){
        while(blank(b[i]))i++;
        const ci=map?map[j]:j,c=cols[ci];
        let v,bytes=null;
        if(b[i]===95){while(alpha(b[i])||b[i]>=48&&b[i]<=57)i++;while(blank(b[i]))i++}
        if(b[i]===39||b[i]===34){const tok=decodeQuote(b,i,b[i]);bytes=tok[0];i=tok[1]}
        else if(b[i]===48&&(b[i+1]===120||b[i+1]===88)){
          i+=2;const s=i;while(i<b.length&&!blank(b[i])&&b[i]!==41&&b[i]!==44)i++;
          bytes=unhex(b.subarray(s,i));
        }else if((b[i]===88||b[i]===120)&&b[i+1]===39){
          const tok=decodeQuote(b,i+1,39);bytes=unhex(tok[0]);i=tok[1]
        }else{
          const s=i;while(i<b.length&&!blank(b[i])&&b[i]!==41&&b[i]!==44)i++;
          const raw=plain.decode(b.subarray(s,i));
          if(/^NULL$/i.test(raw)){v=null;c.nulls++}
          else if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw))v=c.cat==='num'?parseNumber(raw):raw;
          else fail();
        }
        if(bytes!==null){
          if(c.cat==='bin'){v=bytes}
          else{
            try{v=utf.decode(bytes)}catch{stop(name+'의 '+c.name+' 열에서 UTF-8로 읽을 수 없는 값을 발견했습니다. UTF-8 덤프인지 확인해 주세요.')}
            if(c.cat==='num')v=parseNumber(v);
          }
        }
        if(v!==null&&c.cat!=='bin'){
          const str=typeof v==='string'?v:String(v);
          if(str.length*2>c.max){let w=str.length;if(c.cat==='str')for(let p=0;p<str.length;p++)if(str.charCodeAt(p)>255)w++;
            if(w>c.max)c.max=w;}
        }
        row[ci]=v;
        while(blank(b[i]))i++;
        if(b[i++]!==(j===ncol-1?41:44))fail();
      }
      if(t.binary===undefined)t.binary=t.cols.flatMap((c,j)=>c.cat==='bin'?[j]:[]);
      for(const idx of t.binary)if(row[idx]!==null){
        const bytes=row[idx];
        if(!(bytes instanceof Uint8Array))fail();
        row[idx]=await previewImage(bytes,t,idx,meta,images);
        cols[idx].max=32;
      }
      rows.push(row);t.n++;meta.rows++;rowBytes+=i-begin;
      if(rows.length>=12000||rowBytes>3000000){await flush();report()}
      while(blank(b[i]))i++;
      if(i===b.length)break;
      if(b[i++]!==44)fail();while(blank(b[i]))i++;if(i===b.length)fail()
    }
  }
  async function statement(bytes){
    const first=plain.decode(bytes.subarray(0,Math.min(bytes.length,32768)));
    if(at>probeSize){
      const format=formatFromSQL(first);
      if(format)rejectDump(format);
    }
    if(/^CREATE\s+(?:TEMPORARY\s+)?TABLE\b/i.test(first)){
      const m=createRe.exec(first);
      if(!m)stop('테이블 이름 또는 CREATE TABLE 형식을 확인해 주세요.');
      if(mapped.has(m[1]))stop(m[1]+' 테이블 정의가 두 번 나옵니다. 데이터베이스 하나씩 열어 주세요.');
      const t=describe(utf.decode(bytes),m);
      mapped.set(t.name,t);
    }else if(/^(?:INSERT|REPLACE)\b/i.test(first)){
      const m=insertRe.exec(first);
      if(!m)stop('INSERT INTO … VALUES 형식을 읽을 수 없습니다. MySQL 덤프를 선택해 주세요.');
      await insert(bytes,m);
    }else if(/^(?:UPDATE|DELETE|TRUNCATE|LOAD\s+DATA|COPY|DELIMITER)\b/i.test(first)){
      stop('이 파일에는 덤프 이외의 변경 구문이 있습니다. CREATE TABLE과 INSERT INTO가 있는 덤프를 선택해 주세요.');
    }
  }
  if(!file.size)stop('파일이 비어 있습니다. 데이터가 있는 SQL 파일을 선택해 주세요.');
  const step=4*1024*1024;let old=new Uint8Array();
  while(read<file.size){
    const next=Math.min(read+step,file.size),part=new Uint8Array(await file.slice(read,next).arrayBuffer());
    if(!read)checkFormat(part);
    const offset=read-old.length;
    let buf=part;if(old.length){buf=new Uint8Array(old.length+part.length);buf.set(old);buf.set(part,old.length)}
    read=next;
    let i=offset===0&&buf[0]===239&&buf[1]===187&&buf[2]===191?3:0,start=i;
    while(i<buf.length){
      while(blank(buf[i])||buf[i]===59)i++;
      start=i;if(i===buf.length)break;
      if(buf[i]===35||buf[i]===45&&buf[i+1]===45){
        const end=buf.indexOf(10,i+1);if(end<0){if(read===file.size)start=buf.length;break}
        i=end+1;start=i;continue
      }
      if(buf[i]===47&&buf[i+1]===42){
        let end=i+2;while(end<buf.length&&!(buf[end]===42&&buf[end+1]===47))end++;
        if(end>=buf.length){if(read===file.size)stop('끝나지 않은 SQL 주석입니다.');break}
        i=end+2;start=i;continue;
      }
      let quote=0;
      while(i<buf.length){
        const c=buf[i];
        if(quote){if(c===92)i++;else if(c===quote)quote=0}
        else if(c===39||c===34||c===96)quote=c;
        else if(c===59)break;
        else if(c===47&&buf[i+1]===42){
          i+=2;while(i<buf.length&&!(buf[i]===42&&buf[i+1]===47))i++;i++;
        }else if(c===35||c===45&&buf[i+1]===45&&blank(buf[i+2])){while(i<buf.length&&buf[i]!==10)i++}
        i++;
      }
      if(i>=buf.length&&read<file.size)break;
      if(quote)stop('파일이 문자열 중간에서 끝났습니다. 완전한 SQL 덤프를 선택해 주세요.');
      at=offset+Math.min(i,buf.length);
      await statement(buf.subarray(start,i));report();
      i++;start=i;
    }
    old=buf.slice(start);report();
  }
  await flush();
  meta.tables=[...mapped.values()];
  if(!meta.tables.length)stop('읽을 수 있는 테이블이 없습니다. MySQL 또는 MariaDB의 SQL 덤프를 선택해 주세요.');
  for(const t of meta.tables){delete t.binary;if(t.n!==t.chunks.reduce((a,b)=>a+b,0))stop('행 수를 확인할 수 없습니다. 다시 시도해 주세요.')}
  say('표를 준비하고 있습니다',100,meta.rows,'');
  return {meta,blocks,images};
}
