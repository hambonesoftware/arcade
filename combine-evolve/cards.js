// Every word as a collectable card. The numbers on a card are worked out from the recipe book, not made up.
import {catalog,ways,chapters,starter,living,traits,usefulness,total} from './engine.js';
const numbers={};let n=0;export const order=chapters.flatMap(([type])=>Object.values(catalog).filter(x=>x.type===type).map(x=>x.id));for(const id of order)numbers[id]=++n;
// Steps: the fewest rounds of mixing needed to reach a word from the first four.
export const steps=Object.fromEntries(starter.map(id=>[id,0]));
for(let more=true;more;){more=false;for(const id in ways)for(const [a,b] of ways[id])if(a in steps&&b in steps){const d=1+Math.max(steps[a],steps[b]);if(!(id in steps)||d<steps[id]){steps[id]=d;more=true}}}
// Rarer means more steps and fewer recipes. Myths get a push, as they should.
export const ranks=['Common','Uncommon','Rare','Legendary'];
const rarities={},worth=id=>steps[id]-Math.log2(1+ways[id].length)*.9+(catalog[id].type==='myth'?2:0);
[...order].sort((a,b)=>worth(b)-worth(a)||numbers[a]-numbers[b]).forEach((id,i)=>{const u=i/total;rarities[id]=starter.includes(id)?0:u<.05?3:u<.2?2:u<.5?1:0});
export const rarity=id=>rarities[id];
export const chapterOf=Object.fromEntries(chapters);
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const gem=r=>{const g=el('span','gem');g.setAttribute('aria-hidden','true');g.textContent='★'.repeat(r+1);return g};
function art(x){const a=el('span','art');a.append(el('span','pic',x.icon));return a}
// The little card that sits in the binder.
export function small(id){const x=catalog[id],b=el('button','card mini k-'+x.type+' r'+rarity(id));b.type='button';b.dataset.item=id;b.setAttribute('aria-label',x.name+', '+ranks[rarity(id)]);b.append(el('span','name',x.name),art(x),gem(rarity(id)));return b}
export function facedown(left){const d=el('span','card mini down');d.append(el('b','',left.toLocaleString('en')),el('span','','to find'));return d}
const weather=x=>{const g=traits(x);return 'Happiest at '+g.ideal+'°C. '+(g.solar?'Runs on sunshine.':g.consumer?'Needs plenty of plants around.':g.decomposer?'Eats what others leave behind.':'Feeds everybody else.')};
// The full card. word(id) makes a button that leads to another card.
export function large(item,items,word){
  const x=catalog[item.id],r=rarity(x.id),card=el('div','card big k-'+x.type+' r'+r),front=el('div','face front'),back=el('div','face back');
  const top=el('div','cardTop');top.append(el('h3','name',x.name),gem(r));
  const text=el('div','text');
  if(item.parents){const eq=el('div','eq');eq.append(word(item.parents[0]),'+',word(item.parents[1]));text.append(el('p','','You made it from'),eq)}
  else text.append(el('p','',starter.includes(x.id)?'One of the four you started with.':'This one came with you from an earlier game.'));
  if(living(x))text.append(el('p','note',weather(x)));
  const stats=el('dl','stats');for(const [k,v] of [['Steps',steps[x.id]],['Recipes',ways[x.id].length],['Used in',usefulness(x.id)]]){const d=el('div');d.append(el('dt','',k),el('dd','',v));stats.append(d)}
  const foot=el('div','foot');foot.append(el('span','','No. '+numbers[x.id]),el('span','',ranks[r]));
  const kind=el('p','kind',chapterOf[x.type]);front.append(top,art(x),kind,text,stats,foot);
  const into=Object.values(items).filter(y=>y.parents?.includes(x.id)),other=ways[x.id].length-(item.parents?1:0),list=el('div','into');
  back.append(el('h3','name',x.name));
  if(into.length){list.append(...into.slice().reverse().map(y=>word(y.id)));back.append(el('p','','You used it to make'),list)}else back.append(el('p','','You haven’t made anything with this yet.'),el('div','crest',x.icon));
  if(other>0)back.append(el('p','note',other===1?'There is 1 other way to make it.':'There are '+other+' other ways to make it.'));
  back.inert=true;const turn=el('div','turn');turn.append(front,back);card.append(turn);return card;
}
export function flip(card){const on=card.classList.toggle('flipped');card.querySelector('.front').inert=on;card.querySelector('.back').inert=!on;return on}
// ---- looks
export const looks=[['candy','Candy','#ff9ec0'],['story','Storybook','#e9d5aa'],['comic','Comic','#ffd21f'],['palace','Picture Palace','#7a1523']];
const LOOK='combine-evolve-look';
export function currentLook(){const l=document.documentElement.dataset.look;return looks.some(x=>x[0]===l)?l:'candy'}
export function wear(id){document.documentElement.dataset.look=id;document.querySelector('meta[name=theme-color]').content=looks.find(x=>x[0]===id)[2];try{localStorage.setItem(LOOK,id)}catch{}}
