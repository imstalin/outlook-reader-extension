Dear Team,

As part of the BRIKS Canada production migration initiative, we have finalized the deployment and cutover plan for migrating BRIKS from the existing Nackle ecosystem to the new production environment.

The objective is to complete the migration, validate production readiness, deploy the GM Canada patch, complete integration validation, and subsequently decommission the existing Nackle ecosystem.

### Key Owners

| Area                        | Owner(s)            |
| --------------------------- | ------------------- |
| BRIKS Deployment            | MJ, Mani, Jayakumar |
| GM Canada Patch Integration | Shashi, Veersha     |
| QA Validation               | Shuba, Kiran        |
| MongoDB Snapshot & Restore  | Prakash, Jayakumar  |
| URL Mapping                 | Lakshmi             |

### Planned Activities

#### Phase 1 – Assessment & Planning

* Evaluate current BRIKS production data status
* Review repository and deployment readiness
* Confirm MongoDB snapshot and rollback strategy
* Stakeholder communication

#### Phase 2 – Environment Preparation

* Configure production URL mapping
* Create and restore MongoDB snapshots
* Validate restored data

#### Phase 3 – Application Deployment

* CloudFront deployment
* API deployment
* Configuration verification

#### Phase 4 – Testing & Validation

* QA validation and regression testing
* Performance testing
* Stakeholder sanity testing
* Defect resolution

#### Phase 5 – Final Cutover

* Final stakeholder approval
* Latest production backup
* Restore latest snapshot to target environment
* Production verification

#### Phase 6 – GM Canada Patch Deployment

* Deploy GM Canada patch
* Integration validation
* QA sign-off

#### Phase 7 – Integration Validation

* Validate Data Team integration jobs
* End-to-end testing
* Production verification

#### Phase 8 – Nackle Decommission Readiness

* Final health check
* Stakeholder sign-off
* Transition support ownership
* Decommission approval

### Support Ownership

Any future support or enhancement requests related to BRIKS should be routed through Roshni.

Please note that the GM Canada deployment contains environment-specific customizations and should follow the defined support and deployment process.

### Exit Criteria for Nackle Shutdown

* Production migration completed successfully
* CloudFront deployment validated
* API deployment validated
* MongoDB snapshot and restore verified
* QA sign-off completed
* Performance testing completed
* Stakeholder validation completed
* GM Canada patch deployed successfully
* Integration jobs validated
* Support ownership transitioned

Upon successful completion of the above activities and stakeholder approval, we will proceed with decommissioning the existing Nackle ecosystem for BRIKS.

Regards,

MJ
Engineering Manager
