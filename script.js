
// Core simulation logic (EMV + NFC simulator)
const logEl = document.getElementById('log');
const msgStream = document.getElementById('msgStream');
const devRaw = document.getElementById('devRaw');
const devPanel = document.getElementById('devPanel');
const trainingMode = document.getElementById('trainingMode');
const devMode = document.getElementById('devMode');
const bubbleText = document.getElementById('bubbleText');
const cardAnim = document.getElementById('cardAnim');
const tapArea = document.getElementById('tapArea');
const simulateTap = document.getElementById('simulateTap');
const simulateFail = document.getElementById('simulateFail');
const exportJson = document.getElementById('exportJson');
const exportCsv = document.getElementById('exportCsv');
const panInput = document.getElementById('pan');
const amountInput = document.getElementById('amount');
const useToken = document.getElementById('useToken');
const cardTypeSel = document.getElementById('cardType');
const rawHex = document.getElementById('rawHex');

let networkFail = false; let logs = []; let msgLog = [];

function appendLog(txt){ const ts = new Date().toLocaleTimeString(); logs.push({ts,txt}); logEl.textContent = logs.slice(-40).map(l=>`[${l.ts}] ${l.txt}`).join('\n'); logEl.parentElement.scrollTop = logEl.parentElement.scrollHeight; }
function appendMsg(obj){ const ts=new Date().toLocaleTimeString(); msgLog.push({ts,obj}); const pretty = `[${ts}] ${JSON.stringify(obj)}`; msgStream.textContent = msgStream.textContent + '\n' + pretty; msgStream.parentElement.scrollTop = msgStream.parentElement.scrollHeight; if(devMode.checked){ devRaw.textContent = devRaw.textContent + '\n' + pretty; devPanel.classList.remove('dev-hidden'); } }

function simpleHash(s){ let h=0; for(let i=0;i<s.length;i++){ h=(h*31 + s.charCodeAt(i))&0xffffffff; } return ('00000000'+(h>>>0).toString(16)).slice(-8).toUpperCase(); }
function generateAC(pan,amt,counter=1){ const base=pan.replace(/\s/g,'')+'|'+amt+'|'+Date.now()+'|'+counter; return simpleHash(base); }
function tokenizePAN(pan){ const cleaned=pan.replace(/\s/g,''); return 'TKN'+cleaned.slice(-4)+Math.floor(Math.random()*9000+1000); }
function maskPAN(pan){ return '**** **** **** '+pan.replace(/\s/g,'').slice(-4); }

async function simulateTransaction(){
  if(trainingMode.checked){ bubbleText.textContent='Starting simulation...'; }
  appendLog('Tap detected — starting flow');
  msgStream.textContent=''; devRaw.textContent=''; devPanel.classList.add('dev-hidden');

  // animate card
  cardAnim.style.transform='translateY(-32px)';
  await delay(420);

  const pan = panInput.value.trim(); const amount = parseFloat(amountInput.value).toFixed(2);
  const use_token = useToken.checked || cardTypeSel.value.includes('Token');

  // 1. Card: generate AC
  const ac = generateAC(pan,amount);
  const cardMsg = {from:'CARD',action:'GENERATE_AC',AC:ac,ATC:simpleHash(pan+Date.now())};
  appendLog('Card: generated Application Cryptogram (AC)');
  appendMsg(cardMsg);
  if(trainingMode.checked) bubbleText.textContent='Card generates a dynamic cryptogram (AC) proving authenticity.';
  await delay(600);

  // 2. POS: build ISO message (simplified)
  const panOrToken = use_token ? tokenizePAN(pan) : pan.replace(/\s/g,'');
  const iso = {MTI:'0200',PAN:panOrToken,AMT:amount,AC:ac,FIELD22:'07',PAN_IS_TOKEN:use_token};
  appendLog('POS: built authorization request (ISO‑like)');
  appendMsg({from:'POS',iso});
  if(trainingMode.checked) bubbleText.textContent='POS collects EMV data and builds authorization request (Field 55 holds EMV TLV).';
  await delay(700);

  // 3. Acquirer
  appendLog('Acquirer: received request, forwarding to switch');
  appendMsg({from:'ACQUIRER',forward:iso});
  await delay(500);

  // simulate network fail
  if(networkFail){ appendLog('Switch: network failure — cannot reach issuer'); appendMsg({from:'SWITCH',error:'NETWORK_UNREACHABLE'}); await delay(300); appendLog('POS: terminal configured to decline on offline. Transaction DECLINED'); appendMsg({from:'POS',action:'FINAL',result:'DECLINED',reason:'NETWORK_UNREACHABLE'}); cardAnim.classList.add('declined'); if(trainingMode.checked) bubbleText.textContent='Network failure: terminal declines or uses offline fallback based on config.'; cardAnim.style.transform='translateY(0)'; return; }

  // 4. Switch to issuer
  appendLog('Switch: routing to issuer'); appendMsg({from:'SWITCH',route:'ISSUER_XYZ',payload:iso});
  if(trainingMode.checked) bubbleText.textContent='Switch routes the authorization to issuer bank (scheme routing).';
  await delay(700);

  // 5. Issuer decision
  appendLog('Issuer: authorizing...');
  let decision='APPROVED'; let reason='';
  if(parseFloat(amount) > 1000) { decision='DECLINED'; reason='AMOUNT_EXCEEDS_LIMIT'; }
  if(Math.random() < 0.04) { decision='DECLINED'; reason='RISK_CHECK_FAILED'; }
  const issuerResp = {from:'ISSUER',decision,authCode:Math.floor(Math.random()*900000+100000).toString(),reason};
  appendMsg(issuerResp);
  await delay(400);

  // 6. Back to POS
  appendLog('Acquirer: forwarding issuer response to POS'); appendMsg({from:'ACQUIRER',forward:issuerResp});
  appendLog('POS: finalizing transaction — displaying result'); appendMsg({from:'POS',action:'FINAL',result:issuerResp.decision,auth:issuerResp.authCode});

  if(issuerResp.decision==='APPROVED'){ appendLog('Transaction APPROVED'); cardAnim.classList.remove('declined'); cardAnim.classList.add('approved'); if(trainingMode.checked) bubbleText.textContent='Transaction approved — receipt printed and settlement to follow.'; }
  else { appendLog('Transaction DECLINED: '+issuerResp.reason); cardAnim.classList.remove('approved'); cardAnim.classList.add('declined'); if(trainingMode.checked) bubbleText.textContent='Transaction declined — customer notified.'; }

  await delay(600); cardAnim.style.transform='translateY(0)';
}

function delay(ms){ return new Promise(r=>setTimeout(r,ms)); }

simulateTap.addEventListener('click',()=>{ simulateTransaction(); });
tapArea.addEventListener('click',()=>{ simulateTransaction(); });
simulateFail.addEventListener('click',()=>{ networkFail = !networkFail; simulateFail.textContent = networkFail ? 'Clear Network Fail' : 'Toggle Network Fail'; appendLog(networkFail ? 'Network failure simulated ON' : 'Network failure cleared'); });

trainingMode.addEventListener('change',()=>{ document.getElementById('trainingBubble').style.display = trainingMode.checked ? 'block' : 'none'; });
devMode.addEventListener('change',()=>{ document.getElementById('devPanel').classList.toggle('dev-hidden', !devMode.checked); if(!devMode.checked) devRaw.textContent=''; });

exportJson.addEventListener('click',()=>{
  const data = {logs, msgLog, meta:{time:new Date().toISOString(),pan:maskPAN(panInput.value),amount:amountInput.value}};
  const blob = new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a = document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='emv_sim_log.json'; a.click(); URL.revokeObjectURL(a.href);
  appendLog('Exported log as JSON');
});

exportCsv.addEventListener('click',()=>{
  const rows = [['timestamp','source','data']];
  msgLog.forEach(m=>{ rows.push([m.ts, m.obj.from || '', JSON.stringify(m.obj).replace(/"/g,'""')]); });
  const csv = rows.map(r=>r.map(c=>`"${String(c).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv],{type:'text/csv'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='emv_sim_log.csv'; a.click(); URL.revokeObjectURL(a.href);
  appendLog('Exported log as CSV');
});

rawHex.addEventListener('change',()=>{ if(rawHex.checked){ appendLog('Raw hex view enabled (simulated hex)'); } });

function maskPAN(pan){ return '**** **** **** '+pan.replace(/\s/g,'').slice(-4); }

// initial UI state
document.getElementById('trainingBubble').style.display = 'block';
document.getElementById('devPanel').classList.add('dev-hidden');
