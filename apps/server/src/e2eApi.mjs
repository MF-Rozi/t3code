// scripted model for Claude (/v1/messages) and OpenCode (/oai/chat/completions). Steps 4 to 10 fail with one long error.
import http from 'node:http';import fs from 'node:fs';
const S=process.env.E2E_DIR,W='APPLE BRICK CLOUD DRUM EAGLE FLUTE GRAPE HOTEL IVORY JUNGLE'.split(' ');
const LONG='upstream model pool rejected the request. '+'The deployment behind this route is draining and cannot take new work right now. '.repeat(23);
const txt=c=>typeof c==='string'?c:(c??[]).filter(p=>p.type==='text').map(p=>p.text).join('\n');
http.createServer((q,s)=>{const b=[];q.on('data',d=>b.push(d));q.on('end',()=>{let j;try{j=JSON.parse(Buffer.concat(b))}catch{}
 const oai=q.url.startsWith('/oai');const json=(c,o)=>{s.writeHead(c,{'content-type':'application/json'});s.end(JSON.stringify(o))};
 if(!j?.messages||q.url.includes('count_tokens'))return json(200,q.url.includes('count_tokens')?{input_tokens:10}:{data:[]});
 const us=j.messages.filter(m=>m.role==='user').map(m=>txt(m.content).replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g,'').trim()).filter(Boolean),last=us.at(-1)??'',tail=last.slice(-420);
 const step=+(/^Step (\d+):/m.exec(tail)?.[1]??0),ask=/what can you see/i.test(tail);const all=j.messages.map(m=>txt(m.content)).join('\n');
 const seen=W.filter((w,i)=>all.includes(`The code word of step ${i+1} is ${w}.`)),ans=[1,2,3].filter(i=>all.includes(`Answer ${i}: noted.`));
 if(ask)fs.appendFileSync(S+'/api.jsonl',JSON.stringify({via:oai?'opencode':'claude',words:seen.length,missing:W.filter(w=>!seen.includes(w)),csv:all.includes('Use CSV only'),answers:ans,errorCopies:(all.match(/upstream model pool rejected/g)??[]).length,fullCopies:all.split(LONG.trim()).length-1,omitted:/omitted (\d+) items?/.exec(all)?.[1]??null,tail:tail.slice(-60)})+'\n');
 if(step>=4)return json(400,oai?{error:{message:LONG,type:'invalid_request_error'}}:{type:'error',error:{type:'invalid_request_error',message:LONG}});
 const out=step?`Answer ${step}: noted.`:ask?`I can see ${seen.length} of 10 code words: ${seen.join(', ')}.${all.includes('Use CSV only')?' You asked for CSV only.':' I see no export format.'}`:'Ready.';
 if(!j.stream)return json(200,oai?{id:'c',object:'chat.completion',created:1,model:j.model,choices:[{index:0,message:{role:'assistant',content:out},finish_reason:'stop'}],usage:{prompt_tokens:9,completion_tokens:9,total_tokens:18}}:{id:'msg_1',type:'message',role:'assistant',model:j.model,content:[{type:'text',text:out}],stop_reason:'end_turn',stop_sequence:null,usage:{input_tokens:10,output_tokens:5}});
 s.writeHead(200,{'content-type':'text/event-stream'});
 if(oai){const c=(d,f=null)=>s.write('data: '+JSON.stringify({id:'c',object:'chat.completion.chunk',created:1,model:j.model,choices:[{index:0,delta:d,finish_reason:f}]})+'\n\n');c({role:'assistant',content:out});c({},'stop');s.write('data: [DONE]\n\n');return s.end()}
 const e=(t,o)=>s.write(`event: ${t}\ndata: ${JSON.stringify({type:t,...o})}\n\n`),usage={input_tokens:10,output_tokens:5,cache_creation_input_tokens:0,cache_read_input_tokens:0};
 e('message_start',{message:{id:'msg_'+Date.now(),type:'message',role:'assistant',model:j.model,content:[],stop_reason:null,stop_sequence:null,usage}});e('content_block_start',{index:0,content_block:{type:'text',text:''}});e('content_block_delta',{index:0,delta:{type:'text_delta',text:out}});e('content_block_stop',{index:0});e('message_delta',{delta:{stop_reason:'end_turn',stop_sequence:null},usage});e('message_stop',{});s.end();
})}).listen(8899,'127.0.0.1');
