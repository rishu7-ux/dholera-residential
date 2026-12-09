/** Production-bound Apps Script. Source Meta rows (including lead_status) are read-only. Disabled by default. */
function installOmanaProductionPolling() {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('ENABLED') !== '1' || p.getProperty('PRODUCTION_APPROVED') !== '1') throw new Error('Configure approved Production properties first');
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'pollOmanaMetaProduction')) {
    ScriptApp.newTrigger('pollOmanaMetaProduction').timeBased().everyMinutes(5).create();
  }
}
function stopOmanaProductionPolling() {
  PropertiesService.getScriptProperties().setProperty('ENABLED', '0');
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'pollOmanaMetaProduction').forEach(t => ScriptApp.deleteTrigger(t));
}
function pollOmanaMetaProduction() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const p = PropertiesService.getScriptProperties();
    if (p.getProperty('ENABLED') !== '1' || p.getProperty('PRODUCTION_APPROVED') !== '1') return;
    const endpoint = p.getProperty('CRM_ENDPOINT') || '';
    if (endpoint !== 'https://dholeraresidentialplot.com/api/meta/sheets') throw new Error('Production CRM endpoint required');
    const secret = p.getProperty('CRM_SHARED_SECRET');
    if (!secret || secret.length < 32) throw new Error('Shared secret unavailable');
    const forms = (p.getProperty('APPROVED_FORM_IDS') || '').split(',');
    const cutoff = Date.parse(p.getProperty('NOT_BEFORE') || '');
    if (!Number.isFinite(cutoff) || cutoff > Date.now() || !forms.length || forms.some(f => !/^\d{1,40}$/.test(f))) throw new Error('Production scope unavailable');
    const ss = SpreadsheetApp.openById(p.getProperty('SPREADSHEET_ID'));
    const source = ss.getSheetByName(p.getProperty('SOURCE_TAB'));
    if (!source || ['CRM Production Sync State','CRM Consent Evidence'].includes(source.getName())) throw new Error('Invalid source tab');
    const last = source.getLastRow();
    if (last < 2) return;
    const columns = source.getLastColumn();
    const header = source.getRange(1, 1, 1, columns).getDisplayValues()[0];
    ['id','created_time','form_id','full_name','phone_number'].forEach(k => { if (header.indexOf(k) < 0 || header.indexOf(k) !== header.lastIndexOf(k)) throw new Error('Missing or duplicate source header'); });
    const ledger = ss.getSheetByName('CRM Production Sync State') || ss.insertSheet('CRM Production Sync State');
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
      if (!forms.includes(form)) continue;
      if (!/^\d{1,40}$/.test(id)) {
        const marker='INVALID_ROW_'+String(cursor+i);
        const previous=state[marker];
        const next=Date.now()+3600000;
        if (!previous || previous.next<=Date.now()) {
          const invalid=[marker,'BLOCKED',0,next,'INVALID_LEAD_ID',new Date().toISOString()];
          if(previous) ledger.getRange(previous.row,1,1,6).setValues([invalid]);else ledger.appendRow(invalid);
          state[marker]={row:previous?previous.row:ledger.getLastRow(),status:'BLOCKED',attempts:0,next};
          console.log(JSON.stringify({status:'BLOCKED',code:'INVALID_LEAD_ID'}));
        }
        continue;
      }
      const date=dates[i][0];if(date instanceof Date) row.created_time=date.toISOString();
      const previous=state[id];
      if (previous && (['DONE','DUPLICATE','FAILED'].includes(previous.status) || previous.next>Date.now())) continue;
      const time=Date.parse(row.created_time);
      if (Number.isFinite(time) && time<cutoff) continue;
      if (!Number.isFinite(time) || time>Date.now()+300000) {
        const invalid=[id,'BLOCKED',previous?previous.attempts:0,Date.now()+3600000,'INVALID_CREATED_TIME',new Date().toISOString()];
        if (previous) ledger.getRange(previous.row,1,1,6).setValues([invalid]);else ledger.appendRow(invalid);
        state[id]={row:previous?previous.row:ledger.getLastRow(),status:'BLOCKED',attempts:previous?previous.attempts:0,next:invalid[3]};
        console.log(JSON.stringify({status:'BLOCKED',code:'INVALID_CREATED_TIME'}));
        continue;
      }
      let responses;
      try {responses=JSON.parse(evidence[id+':'+form] || 'null');} catch (_) {responses=null;}
      const body=JSON.stringify({row:row,custom_disclaimer_responses:responses});
      const timestamp=String(Math.floor(Date.now()/1000));
      const bytes=Utilities.computeHmacSha256Signature(timestamp+'.'+body,secret,Utilities.Charset.UTF_8);
      const signature='sha256='+bytes.map(b => ('0'+((b+256)%256).toString(16)).slice(-2)).join('');
      const headers={'X-Omana-Timestamp':timestamp,'X-Omana-Signature':signature};
  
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

/** Counts only. Run manually to review backlog; never logs source contacts. */
function reportOmanaProductionSyncHealth() {
  const p = PropertiesService.getScriptProperties();
  const ss = SpreadsheetApp.openById(p.getProperty('SPREADSHEET_ID'));
  const ledger = ss.getSheetByName('CRM Production Sync State');
  const counts = {DONE:0,DUPLICATE:0,RETRY:0,BLOCKED:0,FAILED:0,UNKNOWN:0};
  if (ledger && ledger.getLastRow()>1) {
    const states=ledger.getRange(2,2,ledger.getLastRow()-1,1).getDisplayValues();
    states.forEach(([status]) => {if (Object.prototype.hasOwnProperty.call(counts,status)) counts[status]++;else counts.UNKNOWN++;});
  }
  const triggerCount=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='pollOmanaMetaProduction').length;
  console.log(JSON.stringify({enabled:p.getProperty('ENABLED')==='1',productionApproved:p.getProperty('PRODUCTION_APPROVED')==='1',triggerCount,counts}));
}
