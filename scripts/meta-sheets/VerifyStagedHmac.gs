/** Manual staged challenge only. Never logs the signature, nonce, authorization or key. */
function verifyOmanaStagedHmac() {
  const p=PropertiesService.getScriptProperties();
  const spreadsheet=SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet || spreadsheet.getId() !== '17_Y88jDXpLsgV-bl99C08ZBqpJEKLlkiTAsw-hSwiCo') throw new Error('Wrong bound spreadsheet');
  if (p.getProperty('ENABLED') !== '0' || p.getProperty('PRODUCTION_APPROVED') !== '0') throw new Error('Both activation switches must remain off');
  const endpoint=p.getProperty('META_HMAC_STAGED_URL')||'', nonce=p.getProperty('META_HMAC_CHALLENGE_NONCE')||'', auth=p.getProperty('META_HMAC_CHALLENGE_AUTH')||'', key=p.getProperty('CRM_SHARED_SECRET')||'';
  if (!/^https:\/\/[a-z0-9-]+\.vercel\.app\/api\/internal\/meta-hmac-challenge$/.test(endpoint) || !/^[A-Za-z0-9_-]{43,}$/.test(nonce) || !/^[A-Za-z0-9_-]{43,}$/.test(auth) || !/^[A-Za-z0-9_-]{43,}$/.test(key)) throw new Error('Staged challenge configuration unavailable');
  const bytes=Utilities.computeHmacSha256Signature('omana-meta-hmac-staged-v1.'+nonce,key,Utilities.Charset.UTF_8);
  const signature='sha256='+bytes.map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
  const response=UrlFetchApp.fetch(endpoint,{method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+auth,...(p.getProperty('META_HMAC_VERCEL_BYPASS')?{'x-vercel-protection-bypass':p.getProperty('META_HMAC_VERCEL_BYPASS')}: {})},payload:JSON.stringify({signature:signature}),muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
  const status=response.getResponseCode();let result;try{result=JSON.parse(response.getContentText())}catch{throw new Error('Staged verifier unavailable')}
  if(status!==200 || result.ok!==true || result.deploymentId!==p.getProperty('META_HMAC_EXPECTED_DEPLOYMENT_ID'))throw new Error('Staged verification failed or deployment identity mismatched');
  console.log('PASS: staged server key matches this Apps Script key; activation remains off');
}
