// Levels for the seal, built left to right. Row 0 is the sky and row 13 the sea bed; land normally tops out at row 8.
// # solid, = platform you can jump up through, ~ water, o fish, x urchin, c crab, | checkpoint, F finish.
const ROWS=14;
class Builder{
  constructor(){this.cols=[];}
  add(w,column,extras=[]){const from=this.cols.length;for(let i=0;i<w;i++)this.cols.push(Array.from({length:ROWS},(_,r)=>column(r,i)));
    for(const [ch,x,row,len=1] of extras)for(let i=0;i<len;i++)this.cols[from+x+i][row]=ch;return this;}
  land(w,top=8,extras){return this.add(w,r=>r>=top?'#':'.',extras);}
  pool(w,extras){return this.add(w,r=>r>12?'#':r>=9?'~':'.',extras);}
  // Water under a roof of rock: the only way on is to swim.
  cave(w,extras){return this.add(w,r=>r>12||r>=6&&r<=9?'#':r>=9?'~':'.',extras);}
  done(name){return {name,rows:Array.from({length:ROWS},(_,r)=>this.cols.map(c=>c[r]).join('')),width:this.cols.length};}
}
export const LEVELS=[
  new Builder().land(13,8,[['o',8,6,3]]).land(7,7,[['o',3,5,2]]).land(9,8,[['=',3,5,5],['o',4,4,3]]).pool(11,[['o',3,11],['o',5,10],['o',7,11]])
    .land(8,8,[['|',2,7]]).pool(15,[['=',1,7,4],['=',7,5,4],['o',8,4,3],['o',5,11,3]]).land(6,7).land(14,8,[['o',2,6,3],['F',9,7]]).done('Beach day'),
  new Builder().land(12,8,[['c',9,7]]).land(5,7).land(5,6,[['o',1,4,3]]).land(11,8,[['=',1,5,4],['=',6,3,4],['o',7,2,3],['c',7,7]]).pool(9,[['x',4,12],['o',3,10,3]])
    .land(9,7,[['|',1,6],['c',6,6]]).land(12,8,[['=',1,5,3],['=',5,4,3],['=',9,3,3],['o',9,2,3],['x',7,7]]).pool(8,[['=',2,6,3],['o',2,5,3]]).land(13,8,[['c',4,7],['F',9,7]]).done('Ice stairs'),
  new Builder().land(9).pool(7,[['o',3,10,2]]).cave(10,[['o',3,11,3]]).pool(6,[['x',3,12],['o',2,9,3]]).cave(9,[['x',4,12],['o',4,10,2]]).pool(7,[['=',2,7,3],['o',2,6,3]])
    .land(6,8,[['|',2,7]]).pool(7).cave(14,[['x',4,12],['x',9,10],['o',4,10],['o',9,12]]).pool(6,[['o',2,10,3]]).land(12,8,[['F',8,7]]).done('Under the ice'),
  new Builder().land(9,8,[['c',7,7]]).pool(14,[['=',0,6,4],['=',5,4,4],['=',10,6,4],['o',5,3,4],['x',6,12],['o',9,11,3]]).land(6,7,[['c',3,6]]).land(5,5,[['o',1,3,3]])
    .land(10,8,[['=',3,5,4],['|',1,7],['c',6,7]]).pool(16,[['=',1,7,3],['=',5,5,3],['=',9,3,3],['=',13,5,3],['o',9,2,3],['o',6,11,2],['x',9,12],['x',11,9]]).land(14,8,[['c',4,7],['F',10,7]]).done('Crab bay'),
  new Builder().land(8).land(4,6).land(7,8,[['=',2,5,3],['o',2,4,3],['c',5,7]]).pool(6,[['x',3,9]]).cave(12,[['x',3,10],['x',7,12],['o',7,10,2]]).pool(6,[['o',2,10,2]])
    .land(8,7,[['|',1,6],['c',5,6]]).pool(18,[['=',1,6,3],['=',5,4,3],['=',9,2,3],['=',13,4,4],['o',9,1,3],['o',14,3,2],['x',4,12],['x',10,9],['o',9,11,3]]).land(5,6,[['c',3,5]]).land(15,8,[['=',1,5,3],['o',1,4,3],['x',6,7],['F',11,7]]).done('Big storm'),
];
