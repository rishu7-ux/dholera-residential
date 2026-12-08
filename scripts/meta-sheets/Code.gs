/** Bound Apps Script. Source Meta rows (including lead_status) are read-only. */
function installOmanaTestPolling() {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('ENABLED') !== '1') throw new Error('Configure approved TEST properties first');
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'pollOmanaMetaTest')) {
    ScriptApp.newTrigger('pollOmanaMetaTest').timeBased().everyMinutes(5).create();
  }
}
function stopOmanaTestPolling() {
  PropertiesService.getScriptProperties().setProperty('ENABLED', '0');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'pollOmanaMetaTest').forEach(t => ScriptApp.deleteTrigger(t));
}
function pollOmanaMetaTest() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const p = PropertiesService.getScriptProperties();
    if (p.getProperty('ENABLED') !== '1') return;
    const endpoint = p.getProperty('CRM_ENDPOINT') || '';
    if (!/^https:\/\/[a-z0-9-]+\.vercel\.app\/api\/meta\/sheets$/.test(endpoint)) throw new Error('TEST Preview endpoint required');
    const secret = p.getProperty('CRM_SHARED_SECRET');
    if (!secret || secret.length < 32) throw new Error('Shared secret unavailable');
    const allowed = (p.getProperty('TEST_LEAD_IDS') || '').split(',');
    const forms = (p.getProperty('APPROVED_FORM_IDS') || '').split(',');
    const cutoff = Date.parse(p.getProperty('NOT_BEFORE') || '');
    if (!Number.isFinite(cutoff) || !allowed.length || !forms.length) throw new Error('TEST scope unavailable');
    const ss = SpreadsheetApp.openById(p.getProperty('SPREADSHEET_ID'));
    const source = ss.getSheetByName(p.getProperty('SOURCE_TAB'));
    if (!source || ['CRM Sync State','CRM Consent Evidence'].includes(source.getName())) throw new Error('Invalid source tab');
    const last = source.getLastRow();
    if (last < 2) return;
    const columns = source.getLastColumn();
    const header = source.getRange(1, 1, 1, columns).getDisplayValues()[0];
    ['id','created_time','form_id','full_name','phone_number'].forEach(k => { if (header.indexOf(k) < 0 || header.indexOf(k) !== header.lastIndexOf(k)) throw new Error('Missing or duplicate source header'); });
    const ledger = ss.getSheetByName('CRM Sync State') || ss.insertSheet('CRM Sync State');
    if (!ledger.getLastRow()) ledger.appendRow(['lead_id','status','attempts','next_attempt_ms','result_code','updated_at']);
    const state = {};
    const stateRows = ledger.getDataRange().getValues();
    for (let i=1;i<stateRows.length;i++) state[String(stateRows[i][0])] = {row:i+1, status:stateRows[i][1], attempts:Number(stateRows[i][2])||0, next:Number(stateRows[i][3])||0};
    const evidence = {};
    const evidenceSheet = ss.getSheetByName('CRM Consent Evidence');
    if (evidenceSheet) {
      const entries = evidenceSheet.getDataRange().getDisplayValues();
      // Explicitly reviewed evidence only: lead_id | form_id | provider_responses_json.
      for (let i=1;i<entries.length;i++) evidence[entries[i][0]+':'+entries[i][1]] = entries[i][2];
    }
    let cursor = Number(p.getProperty('CURSOR_ROW')) || 2;
    if (cursor < 2 || cursor > last) cursor = 2;
    const count = Math.min(250,last-cursor+1);
    const rows = source.getRange(cursor,1,count,columns).getDisplayValues();
    const dates = source.getRange(cursor,header.indexOf('created_time')+1,count,1).getValues();
    let sent=0;const started=Date.now();
    for (let i=0;i<rows.length;i++) {
      if (sent>=25 || Date.now()-started>240000) {p.setProperty('CURSOR_ROW',String(cursor+i));return;}
      const row = {};
      header.forEach((key,col) => {if(key !== 'lead_status') row[key]=rows[i][col];});
      const id = String(row.id).trim().replace(/^'/,'').replace(/^(?:l|lead|id):\s*/i,'');
      const form = String(row.form_id).trim().replace(/^'/,'').replace(/^(?:f|form|id):\s*/i,'');
      if (!/^\d+$/.test(id) || !allowed.includes(id) || !forms.includes(form)) continue;
      const date=dates[i][0];if(date instanceof Date) row.created_time=date.toISOString();
      const time=Date.parse(row.created_time);
      if (!Number.isFinite(time) || time<cutoff || time>Date.now()+300000) continue;
      const previous=state[id];
      if (previous && (['DONE','DUPLICATE','FAILED'].includes(previous.status) || previous.next>Date.now())) continue;
      let responses;
      try {responses=JSON.parse(evidence[id+':'+form] || 'null');} catch (_) {responses=null;}
      const body=JSON.stringify({row:row,custom_disclaimer_responses:responses});
      const timestamp=String(Math.floor(Date.now()/1000));
      const bytes=Utilities.computeHmacSha256Signature(timestamp+'.'+body,secret,Utilities.Charset.UTF_8);
      const signature='sha256='+bytes.map(b => ('0'+((b+256)%256).toString(16)).slice(-2)).join('');
      const headers={'X-Omana-Timestamp':timestamp,'X-Omana-Signature':signature};
      const protection=p.getProperty('VERCEL_PROTECTION_BYPASS');
      if (protection) headers['x-vercel-protection-bypass']=protection;
      let code=503,resultCode='NETWORK_RETRY';
      try {
        const response=UrlFetchApp.fetch(endpoint,{method:'post',contentType:'application/json',headers:headers,payload:body,muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
        code=response.getResponseCode();const result=JSON.parse(response.getContentText());
        resultCode=code===200&&result.ok ? (result.duplicate?'DUPLICATE':'DONE') : String(result.code||'REQUEST_FAILED');
      } catch (_) { /* Never log provider response bodies, contact data or secrets. */ }
      sent++;
      const blocked=code>=400&&code<500&&code!==429;
      const attempts=(previous?previous.attempts:0)+(blocked?0:1);
      const status=['DONE','DUPLICATE'].includes(resultCode)?resultCode:blocked?'BLOCKED':attempts>=8?'FAILED':'RETRY';
      const next=status==='BLOCKED'?Date.now()+3600000:Date.now()+Math.min(3600000,30000*Math.pow(2,attempts));
      const data=[id,status,attempts,next,resultCode,new Date().toISOString()];
      if (previous) ledger.getRange(previous.row,1,1,6).setValues([data]);else {ledger.appendRow(data);}
      state[id]={row:previous?previous.row:ledger.getLastRow(),status:status,attempts:attempts,next:next};
      console.log(JSON.stringify({status:status,code:code}));
    }
    p.setProperty('CURSOR_ROW',String(cursor+count>last?2:cursor+count));
  } finally {lock.releaseLock();}
}
