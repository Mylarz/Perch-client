const assert=require('node:assert/strict')
const {archive,readPack}=require('../src/pack.ts')
;(async()=>{
 const sample={name:'Test umlaut ä',files:[],formatVersion:1}
 const zip=archive(sample)
 assert.deepEqual(await readPack(zip),sample)
 const bytes=new Uint8Array(await zip.arrayBuffer())
 bytes[51]^=1
 await assert.rejects(readPack(new Blob([bytes])),/Damaged/)
 await assert.rejects(readPack(zip.slice(0,-5)))
 assert.throws(()=>archive('a'.repeat(1024*1024)),/large/)
 console.log('Pack integrity tests passed')
})().catch(e=>{console.error(e);process.exitCode=1})
