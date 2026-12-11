import { evaluate, ablate, digestOf, sha256Hex, DEFAULT_HARD, DEFAULT_SOFT, evaluated, propose } from '@assay/decision';
import { NOW, baseEvidence, exampleQuote, payIntent } from '../../packages/decision/test/fixtures.js';
const t=(n:string,f:()=>unknown,k=200)=>{f();const s=performance.now();for(let i=0;i<k;i++)f();console.log(n,((performance.now()-s)/k).toFixed(3),'ms')};
const ev:any={intent:payIntent,quote:exampleQuote(),evidence:baseEvidence(),policy:DEFAULT_SOFT,hard:DEFAULT_HARD,nowMs:NOW};
t('evaluate',()=>evaluate(ev)); t('ablate',()=>ablate(ev));
const d=evaluate(ev); t('evaluated+digest',()=>evaluated(propose(ev.intent,ev.policy),ev.evidence,ev.quote,d,[]));
const big=new Uint8Array(1232).fill(7); t('sha256 1232B',()=>sha256Hex(big));
const js=JSON.stringify({a:ev.evidence}); t('sha256 evidenceJSON '+js.length,()=>sha256Hex(new TextEncoder().encode(js)),50);
