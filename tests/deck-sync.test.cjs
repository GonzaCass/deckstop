const assert=require('node:assert/strict');
const test=require('node:test');
const {changes}=require('../electron/deck-sync.cjs');

test('Steam Deck reúne cambios de archivos distintos en ambos sentidos',()=>{
  const original={'uno.sav':'YQ==','dos.sav':'Yg=='};
  const before=changes(original,original).matched;
  const plan=changes({...original,'uno.sav':'Yw=='},{...original,'dos.sav':'ZA=='},before);
  assert.deepEqual({...plan.toPC},{'dos.sav':'ZA=='});
  assert.deepEqual({...plan.toDeck},{'uno.sav':'Yw=='});
  assert.deepEqual(plan.conflicts,[]);
});

test('Steam Deck protege archivos con cambios simultáneos y con versiones iniciales distintas',()=>{
  const original={'partida.sav':'YQ=='};
  const windows={'partida.sav':'Yg=='};
  const deck={'partida.sav':'Yw=='};
  for(const baseline of [{},changes(original,original).matched]){
    const plan=changes(windows,deck,baseline);
    assert.deepEqual(plan.conflicts,['partida.sav']);
    assert.deepEqual({...plan.toPC},{});
    assert.deepEqual({...plan.toDeck},{});
  }
});

test('Steam Deck copia archivos ausentes y detecta diferencias de mayúsculas',()=>{
  const original={'partida.sav':''};
  assert.deepEqual({...changes({},original).toPC},original);
  assert.deepEqual({...changes(original,{}).toDeck},original);
  assert.throws(()=>changes({'partida.sav':''},{'Partida.sav':''}),/mayúsculas/);
});
