/** Document names are product requirements; applicability requires approved company policy. */
export const brokerDocumentCatalog=[
 {kind:'signed-form',label:'Filled and Signed Broker Empanelment Form',hint:'Use the official company-approved form.'},
 {kind:'incorporation',label:'Registration / Incorporation Evidence',hint:'Partnership: partnership deed. LLP/company: registration or incorporation certificate. Not applicable to individuals/proprietors.'},
 {kind:'identity',label:'Masked Aadhaar — Authorized Person',hint:'One authorized person only; do not submit full Aadhaar.'},
 {kind:'pan',label:'PAN Card — Person / Entity',hint:'Individual/proprietor PAN, or entity PAN for partnership, LLP and company.'},
 {kind:'cancelled-cheque',label:'Copy of Cancelled Cheque',hint:'Optional. Upload only if you choose to provide bank details.'},
 {kind:'gst',label:'GST Certificate',hint:'Optional. Upload only if applicable.'},
 {kind:'rera',label:'RERA Registration Certificate',hint:'Optional. Upload only if applicable.'},
] as const;
