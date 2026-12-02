import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {priceTableRows} from './pricing-table.mjs';
import {createPricingRepository} from './pricing-source.mjs';

export async function createNodePricing(){
  const fallback=JSON.parse(await readFile('public/prices.json','utf8'));
  const siteConfig=JSON.parse(await readFile('public/config.json','utf8'));
  const directory=process.env.PRICING_CACHE_DIR||'runtime-cache';
  let cache={};try{cache=JSON.parse(await readFile(join(directory,'pricing.json'),'utf8'))}catch{}
  const repository=createPricingRepository({fallback,cache,timeZone:siteConfig.timeZone,
    loadLocal:async()=>priceTableRows(await readFile('price-list.xlsx')),
    loadSettings:async()=>JSON.parse(await readFile('pricing-source.json','utf8')),
    saveCache:async value=>{
      await mkdir(directory,{recursive:true});
      await writeFile(join(directory,'pricing.tmp'),JSON.stringify(value));
      await rename(join(directory,'pricing.tmp'),join(directory,'pricing.json'));
    },warn:message=>console.warn(message)
  });
  return repository;
}
