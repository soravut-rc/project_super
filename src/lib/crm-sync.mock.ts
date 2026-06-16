// Mock CRM Presale payload. When the real CRM is ready, replace the export
// with a fetch() call that returns the same CrmPresalePayload shape — the
// server function in crm-sync.functions.ts does not need to change.

export type CrmCostCategory =
  | "Labor"
  | "Material"
  | "Outsource"
  | "Travel"
  | "Miscellaneous";

export type CrmPresaleChild = {
  item_description: string;
  estimate_cost: number;
};

export type CrmPresaleParent = {
  category: CrmCostCategory;
  item_description: string;
  children: CrmPresaleChild[];
};

export type CrmPresalePayload = CrmPresaleParent[];

export const CRM_PRESALE_MOCK: CrmPresalePayload = [
  {
    category: "Material",
    item_description: "Investment Cost (Hardware/Software)",
    children: [
      { item_description: "Leyard LUS025 - SMD LED Module", estimate_cost: 169000 },
      { item_description: "Novastar - TU15 Pro", estimate_cost: 21000 },
      { item_description: "Structure & System installation", estimate_cost: 10000 },
    ],
  },
  {
    category: "Outsource",
    item_description: "Operation Cost",
    children: [
      { item_description: "ค่าติดตั้งและค่าใช้จ่ายบริหารงาน", estimate_cost: 37832 },
      { item_description: "ค่าขนส่งและเก็บรักษา", estimate_cost: 5000 },
      { item_description: "Overhead Cost", estimate_cost: 14018.40 },
    ],
  },
];
