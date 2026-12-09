import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {signedYandexTileUrl,handleYandexTile,mapPublicConfig} from '../server/yandex-tiles.mjs';

const apiKey='example-key';
const secret=Buffer.from('0123456789abcdef').toString('base64url');
const env={YANDEX_TILES_API_KEY:apiKey,YANDEX_TILES_SIGNING_SECRET:secret};
test('Yandex tile signature covers the exact URL path and hour in UTC',async()=>{
  const now=new Date('2026-12-09T08:45:12Z');
  const url=new URL(await signedYandexTileUrl({apiKey,secret,x:1,y:2,z:3,now}));
  const signature=url.searchParams.get('signature');
  const path=url.pathname+url.search.split('&signature=')[0];
  const signingKey=createHmac('sha256',Buffer.from(secret,'base64url')).update('2026-12-09T08:00:00Z').digest();
  const expected=createHmac('sha256',signingKey).update(path).digest('base64').replaceAll('+','-').replaceAll('/','_');
  assert.equal(signature,expected);
});
test('signed tile proxy validates coordinates and does not expose secrets in public config',async()=>{
  const config=mapPublicConfig({map:{zoom:16}},env);
  assert.equal(config.map.yandexTilesSigned,true);
  assert.equal(config.map.yandexTilesApiKey,'');
  assert.ok(!JSON.stringify(config).includes(secret));
  const invalid=await handleYandexTile(new Request('https://banya.kiiko.ru/api/yandex-tile?x=99&y=1&z=2'),env,()=>assert.fail('Invalid requests must not reach Yandex'));
  assert.equal(invalid.status,400);
  const response=await handleYandexTile(new Request('https://banya.kiiko.ru/api/yandex-tile?x=1&y=2&z=3'),env,async(url,options)=>{
    assert.equal(new URL(url).origin,'https://tiles.api-maps.yandex.ru');
    assert.ok(new URL(url).searchParams.get('signature'));
    assert.equal(options.headers.Referer,'https://banya.kiiko.ru/');
    return new Response(new Uint8Array([1,2,3]),{headers:{'Content-Type':'image/png'}});
  });
  assert.equal(response.status,200);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()),new Uint8Array([1,2,3]));
});
