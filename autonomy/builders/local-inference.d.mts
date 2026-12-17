import type { ChatMessage, ChatCompletionResponse } from "../../server/_core/aiProviderAdapter";
export declare const model: "hrb-local-coordinator";
export declare function localTransport(messages:ChatMessage[],maxTokens?:number):Promise<ChatCompletionResponse>;
export declare function parseLocal(data:unknown,fingerprint:string):ChatCompletionResponse;
