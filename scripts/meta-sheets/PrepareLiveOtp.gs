/** Preparation only. Run from the bound company spreadsheet after reviewing source. */
function prepareOmanaLiveOtpScript() {
  const expectedId = '17_Y88jDXpLsgV-bl99C08ZBqpJEKLIkiTAsw-hSwiCo';
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss || ss.getId() !== expectedId) throw new Error('Open the approved LIVE OTP spreadsheet');
  const source = ss.getSheetByName('Sheet1');
  if (!source || source.getSheetId() !== 0) throw new Error('Sheet1 and tab ID do not match the approved source');
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('ENABLED') === '1' || p.getProperty('PRODUCTION_APPROVED') === '1') throw new Error('Activation is already enabled; stop and review');
  if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'pollOmanaMetaProduction')) throw new Error('A visible polling trigger exists; stop and review');
  p.setProperties({ENABLED:'0',PRODUCTION_APPROVED:'0',SPREADSHEET_ID:expectedId,SOURCE_TAB:'Sheet1',CRM_ENDPOINT:'https://dholeraresidentialplot.com/api/meta/sheets'}, false);
  console.log(JSON.stringify({spreadsheetId:ss.getId(),sourceTab:source.getName(),sourceTabId:source.getSheetId(),enabled:'0',productionApproved:'0',visibleProductionTriggers:0,credentialsChanged:false}));
}
