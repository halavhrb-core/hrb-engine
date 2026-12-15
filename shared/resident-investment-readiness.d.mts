export const requirements: Readonly<Record<string,string>>;
export function residentInvestmentReadiness(reviewed?: readonly string[]): {
  items: {id:string; label:string; missing:string[]; reviewed:boolean}[];
  readyForInternalReview:boolean;
};
