'use strict';
const $=id=>document.getElementById(id);
const make=(tag,text='',cls='')=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text!=='')el.textContent=text;return el};
const snapshot=$('catalog');
let meta=snapshot?JSON.parse(snapshot.textContent):{rows:0,images:[],tables:[]};
let tables=meta.tables,blocks={},pics={};
$('source').textContent=meta.source||'';
$('source').title=meta.source||'';
const nf=new Intl.NumberFormat('ko-KR'),fmt=n=>nf.format(n), coll=new Intl.Collator('ko');
let t=null,data=[],indices=null,page=1,totalPages=1,sort=-1,dir=0,mode=0,version=0,ready=false,debounce,detailPos=0;
const g=$('grid'),q=$('query'),field=$('field'),lookup=$('lookup'),det=$('detail');
const position=i=>indices?indices[i]:i;
const length=()=>indices?indices.length:data.length;
const size=()=>Number($('size').value);
const menu=b=>document.body.classList.toggle('menu',b);
const compact=s=>s.toLocaleLowerCase('ko').replace(/[\s_.·]/g,'');

$('dbsize').textContent=fmt(tables.length)+'개 테이블 · '+fmt(meta.rows)+'행';
function nav(){
  const frag=document.createDocumentFragment(),key=compact(lookup.value);
  let group='';
  for(const a of tables){
    if($('nonempty').checked&&!a.n)continue;
    if(key&&!compact(a.title+' '+a.name+' '+a.group).includes(key))continue;
    if(a.group!==group){group=a.group;frag.append(make('h3',group))}
    const li=make('button','','navItem'),grouping=make('div');
    grouping.append(make('b',a.title));
    if(a.title!==a.name)grouping.append(make('code',a.name));
    li.append(grouping,make('small',fmt(a.n)));
    li.dataset.name=a.name;li.setAttribute('aria-current',String(t===a));li.title=a.title+' · '+a.name+' · '+fmt(a.n)+'행';
    li.onclick=()=>{menu(false);if(a!==t)openTable(a)};
    frag.append(li);
  }
  if(!group)frag.append(make('p','일치하는 테이블이 없습니다.','noitem'));
  $('tables').replaceChildren(frag);
}
function mark(){for(const el of $('tables').querySelectorAll('button'))el.setAttribute('aria-current',String(el.dataset.name===t.name))}
async function unzip(id){
  const base=snapshot?$('part_'+id).textContent:blocks[id];
  let bytes;
  if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(base);
  else {const s=atob(base);bytes=new Uint8Array(s.length);for(let j=0;j<s.length;j++)bytes[j]=s.charCodeAt(j)}
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}
function message(main,sub='',action=null){
  const div=make('div','','empty');div.append(make('strong',main),make('span',sub));
  if(action){const b=make('button',action[0]);b.onclick=action[1];div.append(make('div'),b)}
  return div;
}
function updateNotice(){
  let msg='';
  if(t.cols.some(c=>c.cat==='bin'))msg='이미지는 행을 선택해 확인하세요. 미리 볼 수 없는 바이너리 값은 크기만 표시합니다.';
  if(t.inferred)msg='열 정의가 없는 테이블입니다. INSERT에 적힌 열 순서대로 텍스트로 표시합니다.';
  $('notice').hidden=!msg;$('notice').textContent=msg;
}
function tabs(){
  $('rowsTab').setAttribute('aria-pressed',String(!mode));$('fieldsTab').setAttribute('aria-pressed',String(!!mode));
  $('tools').hidden=!!mode;$('pager').hidden=!!mode||!ready||!t.n;$('hint').hidden=$('pager').hidden;
}
function controls(on){for(const el of $('tools').querySelectorAll('select,button,input'))el.disabled=!on}
function displayTab(v){mode=v;tabs();g.scrollTo(0,0);if(v)schema();else if(ready)render();else g.replaceChildren(message('데이터를 읽고 있습니다.'))}
async function openTable(a){
  clearTimeout(debounce);const current=++version;
  t=a;mark();sort=-1;dir=0;page=1;mode=0;indices=null;ready=false;data=[];
  $('title').textContent=a.title;$('dbname').textContent=a.title===a.name?'':a.name;$('total').textContent=fmt(a.n);$('columns').textContent=fmt(a.cols.length);
  $('group').textContent=a.group;document.title=a.title+' · SQL Dump to HTML';
  q.value='';$('exact').checked=false;field.replaceChildren(new Option('모든 열','-1'));
  for(const [i,c] of t.cols.entries())field.append(new Option(c.name===c.label?c.name:c.label+'  ('+c.name+')',String(i)));
  tabs();updateNotice();controls(false);$('counter').textContent='';g.scrollTo(0,0);
  g.replaceChildren(message('데이터를 읽고 있습니다.'));
  const batch=[];
  try{
    for(let k=0;k<a.chunks.length;k++){
      const part=await unzip(a.name+'_'+k);
      if(current!==version)return;
      if(part.length!==a.chunks[k])throw Error('row count');
      for(const row of part)batch.push(row);
      if(!mode&&a.chunks.length>1)$('counter').textContent=fmt(batch.length)+' / '+fmt(a.n)+'행';
    }
    if(current!==version)return;
    if(batch.length!==a.n)throw Error('row count');
    data=batch;ready=true;controls(!!a.n);tabs();if(!mode)render();
  }catch(err){
    if(current!==version)return;
    g.replaceChildren(message('테이블을 열지 못했습니다.','파일을 최신 버전의 Chrome 또는 Edge에서 열어 주세요.',['다시 열기',()=>openTable(a)]));
    console.error(err.message);
  }
}
function schema(){
  const table=make('table','','schema'),head=table.createTHead().insertRow(),body=table.createTBody();
  for(const a of ['열 이름','원본 열 이름','자료형','키','NULL 허용','NULL 개수','참조 열'])head.append(make('th',a));
  for(const c of t.cols){
    const row=body.insertRow(),pk=t.pk.includes(c.name);
    row.append(make('td',c.label),make('td',c.name,'mono'),make('td',c.db,'mono'),make('td',pk?'기본 키':c.ref?'외래 키':'–',pk?'pk':''),make('td',c.required?'아니요':'예'),make('td',fmt(c.nulls),'num'));
    const cell=row.insertCell(),target=c.ref&&tables.find(a=>a.name===c.ref.split('.')[0]);
    if(target){
      const b=make('button',c.ref,'toTable mono');b.title=target.title+' 표 열기';
      b.onclick=()=>{lookup.value='';$('nonempty').checked=false;nav();openTable(target);$('tables').querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})};cell.append(b)
    }else cell.textContent=c.ref||'–';
  }
  g.replaceChildren(table);$('counter').textContent=fmt(t.cols.length)+'개 열  ·  기본 키  '+(t.pk.join(', ')||'없음');
}
function sortFilter(){
  if(!ready||!t.n)return;
  clearTimeout(debounce);
  const key=q.value.trim().toLowerCase(),ci=Number(field.value),exact=$('exact').checked;
  let list=null;
  if(key){
    const numeric=/^-?[\d,]+$/.test(key)?key.replaceAll(',',''):key;
    const test=v=>{const needle=typeof v==='number'?numeric:key;const s=v===null?'null':v===''?'빈 문자열':String(v).toLowerCase();return exact?s===needle:s.includes(needle)};
    list=[];
    for(let i=0;i<data.length;i++){
      const row=data[i];
      if(ci>=0?test(row[ci]):row.some(test))list.push(i);
    }
  }
  if(dir&&sort>=0){
    if(!list)list=Array.from({length:data.length},(_,i)=>i);
    const c=t.cols[sort],num=c.cat==='num',standard=c.cat==='dt';
    list.sort((i,j)=>{
      const x=data[i][sort],y=data[j][sort];
      if(x===y)return 0;if(x===null)return 1;if(y===null)return -1;
      if(num&&(typeof x==='string'||typeof y==='string')){
        if(/^-?\d+$/.test(x)&&/^-?\d+$/.test(y)){
          const a=BigInt(x),b=BigInt(y);
          return (a<b?-1:a>b?1:0)*dir
        }
        return (Number(x)-Number(y))*dir
      }
      return (num?x-y:standard?(x<y?-1:1):coll.compare(x,y))*dir;
    });
  }
  indices=list;page=1;if(!mode)render();
}
function reset(){q.value='';field.value='-1';$('exact').checked=false;sort=-1;dir=0;g.scrollLeft=0;sortFilter()}
function changeSort(i){
  if(sort!==i){sort=i;dir=1}else if(dir===1)dir=-1;else{dir=0;sort=-1}
  sortFilter()
}
function put(cell,v,c,full=false){
  if(v===null){cell.append(make('span','NULL','faint'));return}
  if(v===''){cell.append(make('span','빈 문자열','faint'));return}
  if(v==='ACTIVE'&&c.name==='status'){cell.append(make('span',v,'flag'));return}
  const str=!full&&c.cat==='num'&&typeof v==='number'&&!c.id&&Number.isInteger(v)?fmt(v):String(v);
  if(full&&c.db==='json')cell.classList.add('mono');
  if(!full&&c.cat==='num')cell.classList.add('num');
  if(!full&&c.cat==='dt')cell.classList.add('date');
  cell.textContent=str;
}
function render(){
  const left=g.scrollLeft,sz=size(),n=length();
  totalPages=Math.max(1,Math.ceil(n/sz));page=Math.min(Math.max(1,page),totalPages);
  const begin=(page-1)*sz,end=Math.min(n,begin+sz),table=make('table');
  table.id='dataGrid';table.setAttribute('aria-label',t.title);
  const hdr=table.createTHead().insertRow(),body=table.createTBody();
  const first=make('th','행','rno');first.title='원본 행 번호';hdr.append(first);
  t.cols.forEach((c,j)=>{
    const h=make('th','',''+(!j&&c.max<=20?'pin':''));
    const b=make('button'),cap=make('span',c.label),s=sort===j?dir:0;
    h.setAttribute('aria-sort',s?(s===1?'ascending':'descending'):'none');
    if(c.name!==c.label)cap.append(make('code',c.name));b.title=(c.comment||c.label)+' · '+c.db+(t.pk.includes(c.name)?' · 기본 키':'');
    b.append(cap,make('span',s?(s===1?'↑':'↓'):'↕','sorticon'));b.disabled=!n&&!t.n;
    b.onclick=()=>changeSort(j);h.append(b);hdr.append(h);
  });
  for(let i=begin;i<end;i++){
    const original=position(i),row=body.insertRow();row.tabIndex=0;row.dataset.pos=i;
    row.append(make('td',fmt(original+1),'rno'));
    for(let j=0;j<t.cols.length;j++){
      const cell=row.insertCell();if(j===0&&t.cols[j].max<=20)cell.className='pin';
      put(cell,data[original][j],t.cols[j]);
    }
    row.onclick=()=>{if(!window.getSelection().toString())showRow(i)};
    row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();showRow(i)}};
  }
  g.replaceChildren(table);
  if(!t.n)g.append(message('저장된 행이 없습니다.','원본에 테이블 구조만 있습니다.',['열 정보 보기',()=>displayTab(1)]));
  else if(!n)g.append(message('검색 결과가 없습니다.','검색어 또는 검색할 열을 바꿔 보세요.',['검색 초기화',reset]));
  $('counter').textContent=n?fmt(begin+1)+'–'+fmt(end)+' / '+fmt(n)+'행'+(q.value.trim()?' 검색됨':''):t.n?'검색 결과 0행':'0행';
  $('first').disabled=$('prev').disabled=page<=1;$('last').disabled=$('next').disabled=page>=totalPages;
  $('page').value=page;$('pages').textContent=fmt(totalPages);$('page').disabled=totalPages===1;
  $('hint').hidden=!n;g.scrollTo(left,0)
}
function goPage(v){if(!ready||mode)return;const a=parseInt(String(v).replaceAll(',',''),10);page=Number.isFinite(a)?Math.max(1,Math.min(totalPages,a)):page;render()}
function showRow(i){
  if(i<0||i>=length())return;
  detailPos=i;const raw=position(i),row=data[raw];
  if(Math.floor(i/size())+1!==page)goPage(Math.floor(i/size())+1);
  g.querySelector('.focused')?.classList.remove('focused');g.querySelector('[data-pos="'+i+'"]')?.classList.add('focused');
  $('detailTitle').textContent=t.title;$('detailNum').textContent='원본 '+fmt(raw+1)+'행 · '+t.name;
  $('priorRow').disabled=i===0;$('nextRow').disabled=i+1>=length();
  const box=$('fields');box.replaceChildren();
  t.cols.forEach((c,j)=>{
    const v=row[j],wrap=make('div','','field'),label=make('dt',c.label),val=make('dd');
    if(c.name!==c.label)label.append(make('code',c.name));
    if(c.comment)label.title=c.comment;
    put(val,v,c,true);
    if(typeof v==='string'&&(v.length>60||v.includes('\n'))||c.cat==='bin')wrap.classList.add('full');
    const preview=t.previews?.[raw+'_'+j];
    if(c.cat==='bin'&&preview){
      const [id,mime]=preview;
      const im=make('img');im.alt='첨부 이미지';
      im.src='data:'+mime+';base64,'+(snapshot?$('img_'+id).textContent:pics[id]);
      val.append(im);
    }
    wrap.append(label,val);box.append(wrap);
  });
  if(!det.open)det.showModal();det.scrollTop=0;
}
$('rowsTab').onclick=()=>displayTab(0);$('fieldsTab').onclick=()=>displayTab(1);
$('guide').onclick=()=>$('help').showModal();$('closeHelp').onclick=()=>$('help').close();
$('menu').onclick=()=>menu(true);$('hideMenu').onclick=$('shade').onclick=()=>menu(false);
$('reset').onclick=reset;$('exact').onchange=field.onchange=sortFilter;
q.oninput=()=>{clearTimeout(debounce);debounce=setTimeout(sortFilter,t.n>80000?220:60)};
q.onkeydown=e=>{if(e.key==='Enter')sortFilter()};
$('size').onchange=()=>goPage(1);
$('first').onclick=()=>goPage(1);$('prev').onclick=()=>goPage(page-1);$('next').onclick=()=>goPage(page+1);$('last').onclick=()=>goPage(totalPages);
$('page').onchange=()=>goPage($('page').value);$('page').onkeydown=e=>{if(e.key==='Enter')$('page').blur()};
$('page').onfocus=()=>$('page').select();
$('closeDetail').onclick=()=>det.close();det.onclose=()=>g.querySelector('.focused')?.classList.remove('focused');
$('priorRow').onclick=()=>showRow(detailPos-1);$('nextRow').onclick=()=>showRow(detailPos+1);
for(const d of [det,$('help')])d.addEventListener('click',e=>{if(e.target!==d)return;const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()});
lookup.oninput=nav;$('nonempty').onchange=nav;
lookup.onkeydown=e=>{if(e.key==='Enter')$('tables').querySelector('button')?.click()};
document.addEventListener('keydown',e=>{
  if(det.open){if(e.key==='ArrowRight')showRow(detailPos+1);if(e.key==='ArrowLeft')showRow(detailPos-1);return}
  if($('help').open)return;
  if(e.key==='Escape')menu(false);
  if(e.target.matches('input,select'))return;
  if(e.key==='/'&&!mode&&ready){e.preventDefault();q.focus()}
});
if(snapshot){nav();openTable(tables.find(t=>t.n)||tables[0])}
