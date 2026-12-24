// The SQL reader only accepts MySQL/MariaDB. Inspect SQL syntax, never the contents of data cells.
const probeSize=128*1024;
function rejectDump(format){
  const e=new Error('Unsupported dump');
  e.unsupported=format;
  throw e;
}
function formatFromSQL(text,header=false){
  // Replace strings, quoted identifiers and comments with neutral tokens.
  // The last token may be cut off at the sample boundary.
  let s='',i=0,leading=header;
  while(i<text.length){
    const ch=text[i],next=text[i+1];
    if(ch==='#'||ch==='-'&&next==='-'||ch==='/'&&next==='*'){
      const block=ch==='/',p=text.indexOf(block?'*/':'\n',i+1);
      const end=p<0?text.length:p+(block?2:1);
      if(leading){
        const signature=text.slice(i,Math.min(end,i+4096)).replace(/^[\s*#/\-]+/gm,'');
        if(/^(?:Microsoft\s+SQL\s+Server|MS\s*SQL(?:\s+Server)?|SQL\s+Server(?:\s+Management\s+Studio)?)(?=\s*(?:$|[-:]|\d|dump\b|export\b|script\b|backup\b|database\b))/im.test(signature)||/^Object:\s+\w+\s+\[[^\]\r\n]+\].*Script Date:/im.test(signature))return 'MSSQL';
        if(/^Oracle(?:\s+Database)?(?=\s*(?:$|[-:]|\d|dump\b|export\b|data\s+pump\b|SQL\s+Developer\b|database\b|DDL\b))/im.test(signature))return 'Oracle';
      }
      s+='\n';i=end;continue
    }
    if(leading&&!/\s/.test(ch))leading=false;
    if(ch==="'"||ch==='"'||ch==='\x60'||ch==='['){
      const close=ch==='['?']':ch;
      s+=ch==='\x60'?' identifier ':ch+close;
      i++;
      while(i<text.length){
        const v=text[i++];
        if(v==='\\'&&close!==']'){i++;continue}
        if(v===close){if(text[i]===close){i++;continue}break}
      }
      continue
    }
    s+=ch;i++;
  }
  if(/^\s*(?:GO(?:[ \t]+\d+)?[ \t]*;?[ \t]*$|SET\s+(?:ANSI_NULLS|ANSI_PADDING|ANSI_WARNINGS|QUOTED_IDENTIFIER|NOCOUNT|XACT_ABORT|IDENTITY_INSERT|ARITHABORT)\b|USE\s+\[\]|:SETVAR\b|:ON\s+ERROR\b|EXEC(?:UTE)?\s+(?:sys\.|dbo\.)?sp_)/im.test(s)
    ||/\b(?:CREATE\s+(?:TABLE|DATABASE|VIEW|PROCEDURE|SCHEMA)|ALTER\s+TABLE|DROP\s+TABLE(?:\s+IF\s+EXISTS)?|INSERT(?:\s+INTO)?|REFERENCES|FROM|UPDATE|JOIN)\s+(?:\[\]|dbo\s*\.|[\w$]+\s*\.\s*\[\])/i.test(s)
    ||/\[\]\s*(?:\.|\[\]|(?:int|bigint|smallint|varchar|nvarchar|datetime|decimal|bit|uniqueidentifier)\b)|\b(?:IDENTITY\s*\(\s*\d+\s*,|(?:n?varchar|varbinary)\s*\(\s*max\s*\)|PRIMARY\s+KEY\s+(?:NON)?CLUSTERED\b|UNIQUEIDENTIFIER\b|DATETIMEOFFSET\b|DATETIME2\b|NEWID\s*\(|GETDATE\s*\(|TEXTIMAGE_ON\b)/i.test(s))return 'MSSQL';
  if(/^\s*(?:SET\s+(?:DEFINE|SQLBLANKLINES|SERVEROUTPUT|SCAN|FEEDBACK|ECHO|HEADING|VERIFY|TERMOUT)\s+(?:OFF|ON)\b|SET\s+SQLPLUSCOMPATIBILITY\b|REM\s+(?:INSERTING|INSERT|DDL|ORACLE|GENERATED)\b|PROMPT\s+\S|SPOOL\s+\S|WHENEVER\s+SQLERROR\b|ALTER\s+SESSION\s+SET\b|CREATE\s+(?:OR\s+REPLACE\s+)?(?:PACKAGE|SYNONYM)\b|INSERT\s+(?:ALL|FIRST)\b|\/[ \t]*$)/im.test(s)
    ||/\b(?:VARCHAR2|NVARCHAR2|BINARY_FLOAT|BINARY_DOUBLE|XMLTYPE|BFILE|PLS_INTEGER|SYSTIMESTAMP|SYSDATE(?!\s*\()|ROWID|N?CLOB)\b|\bNUMBER\s*(?:\(|,|\)|(?:NOT|NULL|PRIMARY|DEFAULT|GENERATED)\b)|\b(?:TO_DATE|TO_TIMESTAMP(?:_TZ)?|TO_CLOB|HEXTORAW|EMPTY_BLOB|EMPTY_CLOB|UNISTR)\s*\(|\b(?:SEGMENT\s+CREATION|PCTFREE\s+\d|ENABLE\s+ROW\s+MOVEMENT|FROM\s+DUAL\b)|\.\s*(?:NEXTVAL|CURRVAL)\b/i.test(s)
    ||/\b(?:CREATE\s+(?:GLOBAL\s+TEMPORARY\s+)?TABLE|INSERT\s+INTO|ALTER\s+TABLE|DROP\s+TABLE)\s+""\s*\.\s*""/i.test(s))return 'Oracle';
  return '';
}
function checkFormat(bytes){
  const b=bytes.subarray(0,probeSize);
  if(b.length<2)return;
  let encoding='';
  if(b[0]===255&&b[1]===254)encoding='utf-16le';
  else if(b[0]===254&&b[1]===255)encoding='utf-16be';
  else if(b.subarray(0,128).includes(0)){
    let even=0,odd=0;
    const n=Math.min(b.length,128);
    for(let i=0;i<n;i++)if(!b[i]){if(i%2)odd++;else even++}
    if(odd>n/5&&even<n/10)encoding='utf-16le';
    if(even>n/5&&odd<n/10)encoding='utf-16be';
  }
  const sample=new TextDecoder(encoding||'utf-8').decode(b);
  if(/^TAPE/.test(sample)&&b.subarray(0,128).includes(0))rejectDump('MSSQL');
  if(/^[^\r\n]{0,24}EXPORT:V\d+\./i.test(sample))rejectDump('Oracle');
  const format=formatFromSQL(sample,true);
  if(format)rejectDump(format);
  if(encoding||/^[\u0000-\u0008\u000e-\u001a]/.test(sample))rejectDump('other');
}
