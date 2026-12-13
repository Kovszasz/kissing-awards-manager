import test from 'node:test'
import assert from 'node:assert/strict'
import {boxStyle,tagsFor} from '../src/annotations.js'

test('pixel boxes, reversed corners and fractional boxes align',()=>{
  const expected={left:'25%',top:'25%',width:'50%',height:'50%'}
  assert.deepEqual(boxStyle([600,300,200,100],800,400),expected)
  assert.deepEqual(boxStyle([.25,.25,.75,.75],800,400),expected)
  assert.equal(boxStyle(null,800,400).display,'none')
  assert.equal(boxStyle([0,0,2,2]).display,'none')
})
test('gallery combines annotations without duplicate labels',()=>{
  assert.deepEqual(tagsFor({labels:['dance'],guests:[{is_kissing:true}]},{labels:['dance','khh']}),['dance','khh','Kissing','People'])
})
