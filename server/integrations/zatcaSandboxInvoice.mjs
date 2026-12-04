import { createHash, randomUUID } from "node:crypto";

// A standalone first-in-sequence exercise for the developer sandbox.
// These sample transactions never read or write commercial invoice records.
export function makeSandboxInvoice(mode, sellerVat) {
  if (!["reporting", "clearance"].includes(mode) || !/^3\d{13}3$/.test(sellerVat ?? "")) {
    throw new Error("تحقق من نوع العينة والرقم الضريبي لشهادة الاختبار");
  }
  const uuid = randomUUID();
  const now = new Date().toISOString();
  const firstHash = Buffer.from(createHash("sha256").update("0").digest("hex")).toString("base64");
  const address = '<cac:PostalAddress><cbc:StreetName>شارع الاختبار</cbc:StreetName><cbc:BuildingNumber>1234</cbc:BuildingNumber><cbc:CitySubdivisionName>المربع</cbc:CitySubdivisionName><cbc:CityName>الرياض</cbc:CityName><cbc:PostalZone>12345</cbc:PostalZone><cac:Country><cbc:IdentificationCode>SA</cbc:IdentificationCode></cac:Country></cac:PostalAddress>';
  const scheme = '<cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme>';
  function party(name, vat, seller = false) {
    const id = seller ? '<cac:PartyIdentification><cbc:ID schemeID="CRN">1010000000</cbc:ID></cac:PartyIdentification>' : '';
    return '<cac:Party>' + id + address + '<cac:PartyTaxScheme><cbc:CompanyID>' + vat +
      '</cbc:CompanyID>' + scheme + '</cac:PartyTaxScheme><cac:PartyLegalEntity><cbc:RegistrationName>' +
      name + '</cbc:RegistrationName></cac:PartyLegalEntity></cac:Party>';
  }
  const buyerVat = sellerVat === "399999999900003" ? "399999999800003" : "399999999900003";
  return `<?xml version="1.0" encoding="UTF-8"?>
<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
<cbc:ProfileID>reporting:1.0</cbc:ProfileID>
<cbc:ID>HRB-TEST-${uuid}</cbc:ID><cbc:UUID>${uuid}</cbc:UUID>
<cbc:IssueDate>${now.slice(0,10)}</cbc:IssueDate><cbc:IssueTime>${now.slice(11,19)}Z</cbc:IssueTime>
<cbc:InvoiceTypeCode name="${mode === "reporting" ? "0200000" : "0100000"}">388</cbc:InvoiceTypeCode>
<cbc:DocumentCurrencyCode>SAR</cbc:DocumentCurrencyCode><cbc:TaxCurrencyCode>SAR</cbc:TaxCurrencyCode>
<cac:AdditionalDocumentReference><cbc:ID>ICV</cbc:ID><cbc:UUID>1</cbc:UUID></cac:AdditionalDocumentReference>
<cac:AdditionalDocumentReference><cbc:ID>PIH</cbc:ID><cac:Attachment><cbc:EmbeddedDocumentBinaryObject mimeCode="text/plain">${firstHash}</cbc:EmbeddedDocumentBinaryObject></cac:Attachment></cac:AdditionalDocumentReference>
<cac:AccountingSupplierParty>${party("بائع تجريبي",sellerVat,true)}</cac:AccountingSupplierParty>
<cac:AccountingCustomerParty>${mode === "clearance" ? party("مشتري تجريبي",buyerVat) : "<cac:Party/>"}</cac:AccountingCustomerParty>
<cac:Delivery><cbc:ActualDeliveryDate>${now.slice(0,10)}</cbc:ActualDeliveryDate></cac:Delivery>
<cac:PaymentMeans><cbc:PaymentMeansCode>10</cbc:PaymentMeansCode></cac:PaymentMeans>
<cac:TaxTotal><cbc:TaxAmount currencyID="SAR">1.50</cbc:TaxAmount></cac:TaxTotal>
<cac:TaxTotal><cbc:TaxAmount currencyID="SAR">1.50</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="SAR">10.00</cbc:TaxableAmount><cbc:TaxAmount currencyID="SAR">1.50</cbc:TaxAmount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>15</cbc:Percent>${scheme}</cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>
<cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="SAR">10.00</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="SAR">10.00</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="SAR">11.50</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="SAR">11.50</cbc:PayableAmount></cac:LegalMonetaryTotal>
<cac:InvoiceLine><cbc:ID>1</cbc:ID><cbc:InvoicedQuantity unitCode="PCE">1</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="SAR">10.00</cbc:LineExtensionAmount><cac:TaxTotal><cbc:TaxAmount currencyID="SAR">1.50</cbc:TaxAmount><cbc:RoundingAmount currencyID="SAR">11.50</cbc:RoundingAmount></cac:TaxTotal><cac:Item><cbc:Name>صنف اختبار</cbc:Name><cac:ClassifiedTaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>15</cbc:Percent>${scheme}</cac:ClassifiedTaxCategory></cac:Item><cac:Price><cbc:PriceAmount currencyID="SAR">10.00</cbc:PriceAmount></cac:Price></cac:InvoiceLine>
</Invoice>`;
}
