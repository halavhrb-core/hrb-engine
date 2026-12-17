import StatementView from "./StatementView";

export default function BankAccounts() {
  return <StatementView title="البنوك" ledgers={["كشف الحساب الدفتري للبنك"]}
    note="اختر الحساب الذي تستخدمه المنشأة للبنك. مصدر الرصيد هو القيود المرحّلة في دفتر المنشأة، ولا تتصل الصفحة بالبنك." />;
}
