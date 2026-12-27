import {test} from 'node:test'
import assert from 'node:assert/strict'
import {corpus,schedule,occurrences} from '../public/insights.js'
const a={id:1,scene:'news',cues:[{text:'I want to go, GO.'}]}
const b={id:2,scene:'daily',cues:[{text:'Go now.'}]}
const lib=[a,b,{...a,id:3}]
test('dedup, restrict scene, and match reductions',()=>{
 assert.equal(corpus(lib).total,7)
 assert.equal(corpus(lib).list[0].count,3)
 assert.equal(corpus(lib,'news',3).list[0].term,'want to')
 assert.equal(corpus(lib,'daily',3).list.length,0)
 assert.equal(occurrences(lib,'go').length,3)
 assert.equal(occurrences(lib,'g').length,0)
})
test('skip missing media, progress, reset and review',()=>{
 const log=['progress','replay','replay','replay','known','hard'].map(type=>({type,mediaId:1,index:0,at:1}))
 assert.equal(schedule([],log).length,0)
 assert.equal(schedule(lib,log.slice(0,3)).length,0)
 assert.equal(schedule(lib,log.slice(0,4))[0].due,0)
 assert.equal(schedule(lib,log.slice(0,5))[0].due,86400001)
 assert.equal(schedule(lib,log)[0].level,0)
})
