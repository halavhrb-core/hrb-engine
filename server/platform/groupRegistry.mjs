// Owner-only development inventory; not a public route or production readiness assertion.
// Do not include credentials, customer data, or private recordings.
export const INVENTORY = {
  "schemaVersion": 1,
  "observedOn": "2026-12-06",
  "productionFreeze": true,
  "products": [
    {
      "id": "business",
      "name": "HRB Business",
      "sourceState": "SOURCE_PRESENT",
      "releaseRef": null,
      "sourceRefs": [
        {
          "repository": "halavhrb-core/hrb-engine",
          "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
          "path": "package.json"
        },
        {
          "repository": "halavhrb-core/hrb-engine",
          "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
          "path": "server/db.ts"
        },
        {
          "repository": "halavhrb-core/hrb-engine",
          "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
          "path": "server/platform/governance.ts"
        }
      ],
      "next": "Prove PostgreSQL/tenant isolation, identity, storage and first-customer admission without modifying production."
    },
    {
      "id": "smart-home",
      "name": "HRB Smart Home",
      "sourceState": "SOURCE_PRESENT",
      "releaseRef": null,
      "sourceRefs": [
        {
          "repository": "halavhrb-core/HRB_MASTER_REGISTRY",
          "commit": "92e028cf63650b9f9cbaed4f6cc878d813bf4488",
          "path": "code/hrb-engine/client/src/xr/home-protection/index.ts"
        },
        {
          "repository": "halavhrb-core/hrb-engine",
          "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
          "path": "server/smartEdge/routes.ts"
        }
      ],
      "next": "Inventory reusable edge and XR components; prove standalone authorized local control and offline recovery."
    },
    {
      "id": "sawti",
      "name": "Sawti",
      "sourceState": "SOURCE_PRESENT",
      "releaseRef": null,
      "sourceRefs": [
        {
          "repository": "halavhrb-core/hrb-audio",
          "commit": "02cd27e00fbc6343db76a0feae85bb5444fa1746",
          "path": "README.md"
        },
        {
          "repository": "halavhrb-core/hrb-audio",
          "commit": "02cd27e00fbc6343db76a0feae85bb5444fa1746",
          "path": "isolate.py"
        },
        {
          "repository": "halavhrb-core/hrb-audio",
          "commit": "02cd27e00fbc6343db76a0feae85bb5444fa1746",
          "path": "tests/check_faint.py"
        }
      ],
      "next": "Preserve originals; prove standalone consent-based recording, local processing, indexing and recovery; do not infer mobile background capabilities."
    },
    {
      "id": "office",
      "name": "HRB Office",
      "sourceState": "SOURCE_PRESENT",
      "releaseRef": null,
      "sourceRefs": [
        {
          "repository": "halavhrb-core/hrb-engine",
          "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
          "path": "shared/office-services.mjs"
        },
        {
          "repository": "halavhrb-core/hrb-engine",
          "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
          "path": "shared/office-readiness.test.ts"
        },
        {
          "repository": "halavhrb-core/hrb-engine",
          "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
          "path": "docs/operations/checkpoints/2026-12-06-office-p0-readiness.md"
        }
      ],
      "next": "Reuse office_services; prove persistent authorized cases, isolation, fee/deadline receipts and independent release. Portal handoff only."
    }
  ],
  "sharedServices": [
    "ai-agents",
    "automation",
    "identity",
    "storage-backup",
    "billing",
    "notifications",
    "connectors",
    "observability-audit"
  ],
  "command": {
    "sourceRefs": [
      {
        "repository": "halavhrb-core/hrb-engine",
        "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
        "path": "client/src/pages/CommandCenter.tsx"
      },
      {
        "repository": "halavhrb-core/hrb-engine",
        "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
        "path": "client/src/pages/admin/CommandCenter.tsx"
      }
    ],
    "integration": "NOT_CONNECTED_TO_GROUP_SNAPSHOT"
  },
  "blockers": [
    {
      "id": "canonical-ci",
      "scope": "business",
      "state": "OBSERVED_FAILURE",
      "source": {
        "repository": "halavhrb-core/hrb-engine",
        "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
        "path": "docs/operations/CURRENT_STATE.md"
      },
      "detail": "Two push workflow runs for the observed canonical commit returned startup_failure; full new candidate CI not run."
    },
    {
      "id": "production-parity",
      "scope": "group",
      "state": "UNVERIFIED",
      "source": {
        "repository": "halavhrb-core/hrb-engine",
        "commit": "097047325fcfaf81cf75ee56213b7329cec395fe",
        "path": "docs/operations/CURRENT_STATE.md"
      },
      "detail": "No current host release receipt, database/restore or port inventory in this session."
    }
  ],
  "commonGates": [
    "standalone-build",
    "standalone-install",
    "independent-release",
    "independent-subscription",
    "tenant-and-product-isolation",
    "auth-and-authorization",
    "core-outage-recovery",
    "backup-restore",
    "security-review",
    "human-release-approval"
  ],
  "extraGates": {
    "business": [
      "postgresql-isolation",
      "first-customer-admission"
    ],
    "smart-home": [
      "local-offline-control",
      "authorized-device-control"
    ],
    "sawti": [
      "consent-and-original-preservation",
      "mobile-os-limits"
    ],
    "office": [
      "authorized-case-persistence",
      "approval-and-payment-handoff"
    ]
  }
};
export function makeGroupSnapshot(inventory, { observedAt = null } = {}) {
  if (inventory.schemaVersion !== 1 || inventory.productionFreeze !== true) throw new Error("INVALID_GOVERNANCE");
  const ids=inventory.products.map(p=>p.id);
  if (ids.length!==4 || new Set(ids).size!==4 || !["business","smart-home","sawti","office"].every(id=>ids.includes(id))) throw new Error("INVALID_PRODUCT_SET");
  if (observedAt!==null && (typeof observedAt!=="string" || Number.isNaN(Date.parse(observedAt)))) throw new Error("INVALID_OBSERVATION_TIME");
  const copy=v=>JSON.parse(JSON.stringify(v));
  return {schemaVersion:1,inventoryDate:inventory.observedOn,generatedAt:observedAt,productionFreeze:true,
    runtimeEvidence:"NOT_COLLECTED",
    productionReady:false,counts:{products:ids.length,sourceLocated:inventory.products.filter(p=>p.sourceState==="SOURCE_PRESENT").length,standaloneVerified:0,productionVerified:0},
    products:inventory.products.map(p=>{
      const gates=[...inventory.commonGates,...(inventory.extraGates[p.id]??[])];
      if(new Set(gates).size!==gates.length||!p.sourceRefs.length||p.sourceRefs.some(r=>!/^([a-f0-9]{40})$/.test(r.commit)||!r.path||!r.repository))throw new Error("INVALID_SOURCE_OR_GATE");
      return {id:p.id,name:p.name,sourceState:p.sourceState,sourceRefs:copy(p.sourceRefs),releaseRef:null,standalone:"UNVERIFIED",production:"UNVERIFIED",gates:gates.map(id=>({id,state:"UNVERIFIED",receipt:null})),next:p.next};
    }),
    sharedServices:inventory.sharedServices.map(id=>({id,runtime:"UNVERIFIED",failurePolicy:"ISOLATE_AND_DEGRADE",accessPolicy:"PRODUCT_AND_TENANT_SCOPED"})),
    command:copy(inventory.command),blockers:copy(inventory.blockers)};
}
