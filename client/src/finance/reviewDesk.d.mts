type Payment = {date:string, reference:string|null, amount:string, invoiceNumber:string|null};
type Lookup = (params:{from:string,to:string}) => Promise<{rows:Payment[],truncated:boolean}>;
export function mountDesk(root:HTMLElement,lookup?:Lookup):()=>void;
