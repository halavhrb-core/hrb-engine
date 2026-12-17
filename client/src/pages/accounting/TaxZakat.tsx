import StatementView from "./StatementView";

export default function TaxZakat() {
  return <StatementView title="الضرائب والزكاة" invoices ledgers={["حساب الضريبة", "حساب الزكاة"]}
    note="راجع الضريبة المسجّلة في الفواتير وقيود الحسابات التي تختارها. لا يحسب هذا العرض الالتزام النظامي ولا يرسل إقرارًا." />;
}
