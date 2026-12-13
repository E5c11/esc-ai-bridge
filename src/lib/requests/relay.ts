/** A `machines/{m}/requests/{r}` document as the phone reads it (PROTOCOL.md "Requests"). */
export interface RequestDoc {
  requestId: string;
  /** The sealed request; null when the field is missing or not a string. */
  sealed: string | null;
  /** Server time; null when not (yet) a timestamp. */
  createdAt: Date | null;
  expiresAt: Date | null;
  /** True once the document carries an `answer`. */
  answered: boolean;
}

/** The `answer` fields the phone chooses; the relay adds `answeredAt` as server time (PROTOCOL.md "Answers"). */
export interface AnswerFields {
  decision: "approve" | "deny";
  phone: string;
  authenticatorData: string;
  clientDataJSON: string;
  signature: string;
}

/** The relay reads and writes the request screens need, so their logic is testable without Firebase. */
export interface RequestRelay {
  listRequests(machineUid: string): Promise<RequestDoc[]>;
  /** Null when the document doesn't exist. */
  getRequest(machineUid: string, requestId: string): Promise<RequestDoc | null>;
  /** Adds only the field `answer` `{...fields, answeredAt: serverTime}` to the request document. */
  writeAnswer(machineUid: string, requestId: string, answer: AnswerFields): Promise<void>;
}
