import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';

const WIKI_EXTRACT_LIMIT = 500;
const CANONICAL_TITLE = '정식 문서';
const REDIRECT_TITLE = '줄임말';
const MISSING_TITLE = '없는 문서';

// 실제 위키백과처럼 redirects=1 일 때만 리디렉션 대상 문서의 본문을 돌려주는 가짜 fetch
async function fakeWikiFetch(url) {
    const { searchParams } = new URL(url);
    const title = searchParams.get('titles');
    const followsRedirects = searchParams.get('redirects') === '1';
    let pages;
    if (title === CANONICAL_TITLE) {
        pages = { 1: { pageid: 1, title, extract: '가'.repeat(WIKI_EXTRACT_LIMIT + 100) } };
    } else if (title === REDIRECT_TITLE) {
        pages = followsRedirects
            ? { 1: { pageid: 1, title: CANONICAL_TITLE, extract: '리디렉션 본문' } }
            : { 2: { pageid: 2, title } };
    } else {
        pages = { '-1': { title, missing: '' } };
    }
    return { json: async () => ({ query: { pages } }) };
}

async function fetchWiki(query) {
    const source = (await readFile(new URL('background.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, '');
    let listener;
    const chrome = {
        runtime: {
            onInstalled: { addListener() {} },
            getManifest: () => ({ version: 'test' }),
            onMessage: { addListener: fn => { listener = fn; } }
        }
    };
    new Function('chrome', 'fetch', stripTypeScriptTypes(source))(chrome, fakeWikiFetch);
    return new Promise(resolve => listener({ action: 'FETCH_WIKI', query }, {}, resolve));
}

test('FETCH_WIKI가 리디렉션 제목은 대상 문서 도입부를 반환합니다.', async () => {
    assert.deepEqual(await fetchWiki(REDIRECT_TITLE), { result: '리디렉션 본문' });
});

test('FETCH_WIKI가 정식 제목은 500자까지 본문을, 없는 제목은 null을 반환합니다.', async () => {
    assert.equal((await fetchWiki(CANONICAL_TITLE)).result.length, WIKI_EXTRACT_LIMIT);
    assert.deepEqual(await fetchWiki(MISSING_TITLE), { result: null });
});
