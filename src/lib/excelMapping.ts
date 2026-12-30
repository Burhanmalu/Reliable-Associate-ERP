export type ImportFieldKey =
  | "loanNumber"
  | "customerName"
  | "pos"
  | "totalAmountOverdue"
  | "emiAmountOverdue"
  | "emi"
  | "lppBccDue"
  | "branchName"
  | "hub"
  | "dpd"
  | "totalBounce"
  | "noOfEmiReceived"
  | "lastPaymentDate"
  | "lastPaymentAmount"
  | "fatherName"
  | "spouseName"
  | "motherName"
  | "disbDate"
  | "dateOfBirth"
  | "emiStartDate"
  | "lastEmiDate"
  | "tenor"
  | "totalFinance"
  | "companyName"
  | "residenceAddress"
  | "officeAddress"
  | "phoneNumber"
  | "reference1Name"
  | "reference1Mobile"
  | "reference2Name"
  | "reference2Mobile"
  | "feedback"
  | "feedbackDate"
  | "landmark"
  | "assignedTo";

export interface ImportFieldDefinition {
  key: ImportFieldKey;
  label: string;
  required?: boolean;
  aliases: string[];
}

// Exact 32 official fields in the exact specified order
export const IMPORT_FIELDS: ImportFieldDefinition[] = [
  {
    key: "loanNumber",
    label: "Loan_no",
    required: true,
    aliases: ["loan_no", "loanno", "loannumber", "loanid", "accountno"],
  },
  {
    key: "customerName",
    label: "CustomerName",
    aliases: ["customername", "customer name", "name", "borrowername", "applicantname"],
  },
  {
    key: "pos",
    label: "POS",
    aliases: ["pos", "principaloutstanding", "principalbalance", "principalos"],
  },
  {
    key: "totalAmountOverdue",
    label: "TOTAL_AMOUNT_OVERDUE",
    aliases: ["total_amount_overdue", "totalamountoverdue", "totaloverdue", "totaloverdueamount"],
  },
  {
    key: "emiAmountOverdue",
    label: "EMI_AMT_OVERDUE",
    aliases: ["emi_amt_overdue", "emiamtoverdue", "emiamountoverdue", "emi_amount_overdue", "emioverdue", "overdueemi"],
  },
  {
    key: "emi",
    label: "INSTALLMENT_AMT",
    aliases: ["installment_amt", "installmentamt", "installmentamount", "instalmentamount", "instalment", "installment", "emi", "emiamount"],
  },
  {
    key: "lppBccDue",
    label: "LPP+BCC_Due",
    aliases: ["lpp+bcc_due", "lpp+bccdue", "lppbccdue", "lpp+bcc", "lppbcc", "lppdue+bccdue", "lpp/bccdue", "lppcbc", "lpp+cbc"],
  },
  {
    key: "branchName",
    label: "Branch",
    aliases: ["branch", "branchname", "branch_name", "bankbranch"],
  },
  {
    key: "hub",
    label: "Hub",
    aliases: ["hub", "hubname", "hub_name", "locationhub"],
  },
  {
    key: "dpd",
    label: "CURRENT_DPD",
    aliases: ["current_dpd", "currentdpd", "dpd", "dayspastdue"],
  },
  {
    key: "totalBounce",
    label: "Total_Bounce",
    aliases: ["total_bounce", "totalbounce", "bounce", "bounces", "totalbounces"],
  },
  {
    key: "noOfEmiReceived",
    label: "No_Of_EMI_Received",
    aliases: ["no_of_emi_received", "noofemireceived", "emireceived", "receivedemi", "noofemisreceived"],
  },
  {
    key: "lastPaymentDate",
    label: "LAST PAY DATE",
    aliases: ["lastpaydate", "last pay date", "lastpaymentdate", "lastpayment_date", "lastpaiddate", "lpd"],
  },
  {
    key: "lastPaymentAmount",
    label: "LastpayAmount",
    aliases: ["lastpayamount", "lastpaymentamount", "lastpaidamount", "lpa"],
  },
  {
    key: "fatherName",
    label: "Father's_Name",
    aliases: ["father's_name", "fathersname", "fathername", "father_name", "fathersfullname"],
  },
  {
    key: "spouseName",
    label: "Spouse_Name",
    aliases: ["spouse_name", "spousename", "spouse", "husbandname", "wifename"],
  },
  {
    key: "motherName",
    label: "Mother_Name",
    aliases: ["mother_name", "mothername", "mothersname", "mother"],
  },
  {
    key: "disbDate",
    label: "DisbDate",
    aliases: ["disbdate", "disb_date", "disbursementdate", "disbursaldate"],
  },
  {
    key: "dateOfBirth",
    label: "Date of Birth",
    aliases: ["dateofbirth", "date_of_birth", "dob", "birthdate", "birth_date"],
  },
  {
    key: "emiStartDate",
    label: "EMI Start Date",
    aliases: ["emistartdate", "emi_start_date", "firstemidate"],
  },
  {
    key: "lastEmiDate",
    label: "Last EMI Date",
    aliases: ["lastemidate", "last_emi_date", "maturitydate"],
  },
  {
    key: "tenor",
    label: "Tenor",
    aliases: ["tenor", "tenure", "loantenor", "loantenure"],
  },
  {
    key: "totalFinance",
    label: "TotalFinanceAmt",
    aliases: ["totalfinanceamt", "totalfinance", "totalfinanced", "financeamount", "loanamount", "sanctionedamount"],
  },
  {
    key: "companyName",
    label: "Company_Name",
    aliases: ["company_name", "companyname", "employer", "employername", "organization", "company", "workplace"],
  },
  {
    key: "residenceAddress",
    label: "Res Add",
    aliases: ["resadd", "res_add", "residenceaddress", "residentialaddress", "homeaddress", "currentaddress", "address1", "primaryaddress", "address"],
  },
  {
    key: "officeAddress",
    label: "Off Add",
    aliases: ["offadd", "off_add", "officeaddress", "workplaceaddress", "companyaddress", "workaddress", "address2", "secondaryaddress"],
  },
  {
    key: "phoneNumber",
    label: "Mobile",
    aliases: ["mobile", "mobileno", "mobilenumber", "phonenumber", "phone", "contactnumber", "contactno"],
  },
  {
    key: "reference1Name",
    label: "REFERENCE1_NAME",
    aliases: ["reference1_name", "reference1name", "ref1name", "ref1"],
  },
  {
    key: "reference1Mobile",
    label: "REF1_PHONE1",
    aliases: ["ref1_phone1", "ref1phone1", "reference1_number", "reference1number", "reference1mobile", "ref1mobile", "ref1number", "ref1phone"],
  },
  {
    key: "reference2Name",
    label: "REFERENCE2_NAME",
    aliases: ["reference2_name", "reference2name", "ref2name", "ref2"],
  },
  {
    key: "reference2Mobile",
    label: "REF_PHONE1",
    aliases: ["ref_phone1", "refphone1", "ref2_phone1", "ref2phone1", "reference2_number", "reference2number", "reference2mobile", "ref2mobile", "ref2number", "ref2phone"],
  },
  {
    key: "feedback",
    label: "Feedback",
    aliases: ["feedback", "customerfeedback", "remarks", "followupfeedback", "feedbackdescription", "latestfeedback"],
  },
  {
    key: "feedbackDate",
    label: "Feedback_Date",
    aliases: ["feedback_date", "feedbackdate", "latestfeedbackdate", "followupdate", "remarkdate"],
  },
  {
    key: "landmark",
    label: "Landmark",
    aliases: ["landmark", "nearby"],
  },
  {
    key: "assignedTo",
    label: "Assigned To",
    aliases: ["assignedto", "assigned_to", "assigneduser", "assignedtouser", "executive", "owner"],
  },
];

export function cleanExcelText(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/[\u00A0\u200B\uFEFF]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeHeader(header: string): string {
  return cleanExcelText(header)
    .toLowerCase()
    .replace(/₹/g, "")
    .replace(/[^a-z0-9+]/g, "");
}

export function autoMapHeaders(
  headers: string[]
): Record<ImportFieldKey, string> {
  const mapping = {} as Record<ImportFieldKey, string>;
  const usedHeaders = new Set<string>();

  for (const field of IMPORT_FIELDS) {
    mapping[field.key] = "";
    const normalizedAliases = new Set([
      normalizeHeader(field.label),
      ...field.aliases.map(normalizeHeader),
    ]);
    const match = headers.find(
      (h) => !usedHeaders.has(h) && normalizedAliases.has(normalizeHeader(h))
    );
    if (match) {
      mapping[field.key] = match;
      usedHeaders.add(match);
    }
  }

  return mapping;
}
