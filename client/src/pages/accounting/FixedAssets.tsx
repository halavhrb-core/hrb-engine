import StatementView from "./StatementView";

export default function FixedAssets() {
  return <StatementView title="الأصول الثابتة والإهلاك"
    ledgers={["حساب تكلفة الأصل", "حساب مجمّع الإهلاك", "حساب مصروف الإهلاك"]}
    note="راجع قيود التكلفة والإهلاك المسجّلة لكل حساب تختاره. لا ينشئ هذا العرض قسط إهلاك أو قيدًا جديدًا." />;
}
