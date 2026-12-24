// Test the worker packaged into the standalone HTML file without any external modules.
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { gunzipSync } from 'node:zlib';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const kit = JSON.parse(html.match(/<script id="kit" type="application\/json">([\s\S]+?)<\/script>/)[1]);

async function dispatch(data) {
  let result;
  const self = {};
  runInNewContext(kit.worker, {
    TextDecoder, TextEncoder, Blob, Response, CompressionStream, DecompressionStream,
    btoa, atob, performance, self, postMessage: message => { result = message; }
  });
  await self.onmessage({ data });
  return result;
}

function read(sql) {
  return dispatch({ task: 'read', file: new File([sql], 'example.sql') });
}

function rows(block) {
  return JSON.parse(gunzipSync(Buffer.from(block, 'base64')));
}

test('example retains table comments, links, codes, empty strings and NULLs', async () => {
  const result = await read(kit.example);
  assert.equal(result.kind, 'loaded');
  const { tables, rows: count } = result.meta;
  assert.equal(count, 9);
  assert.equal(tables.length, 3);
  assert.equal(tables[1].title, '도서 목록');
  assert.equal(tables[1].cols[2].ref, 'shelves.id');
  assert.equal(tables[2].n, 0);
  const books = rows(result.blocks.books_0);
  assert.equal(books[0][0], '000014');
  assert.equal(books[1][6], null);
  assert.equal(books[3][6], '');
  const saved = await dispatch({ task: 'excel', meta: result.meta, blocks: result.blocks, template: kit.excel });
  assert.equal(saved.kind, 'saved');
  assert.equal(await saved.blob.slice(0, 2).text(), 'PK');
});

test('INSERT without DDL preserves column order and strings', async () => {
  const result = await read("INSERT INTO item VALUES ('a,b','it''s ok',12);");
  assert.equal(result.kind, 'loaded');
  assert.deepEqual(rows(result.blocks.item_0), [['a,b', "it's ok", '12']]);
});

test('SQL keywords appearing inside cells do not identify the dump dialect', async () => {
  const result = await read("CREATE TABLE docs (note text); INSERT INTO docs VALUES ('SET DEFINE OFF;'),('CREATE TABLE [dbo].[x]');");
  assert.equal(result.kind, 'loaded');
  assert.equal(result.meta.rows, 2);
});

test('unsupported dialects and broken rows stop conversion', async () => {
  assert.equal((await read('CREATE TABLE t (v VARCHAR2(40));')).format, 'Oracle');
  assert.equal((await read('USE [Example]\nGO\nSET ANSI_NULLS ON;')).format, 'MSSQL');
  assert.equal((await read('CREATE TABLE t (n INT); INSERT INTO t VALUES (1,2);')).kind, 'fail');
});
