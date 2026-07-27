# FlowDocker E-Office USB Token Agent

`FlowDocker.EOffice.Agent` is a Windows/.NET 8 desktop agent. It must be installed per machine, configured with the fixed E-Office HTTPS origin, and registered for `flowdocker-eoffice-sign://`. It never accepts a host, PDF, JWT, PIN, certificate or file path from the URI.

The included DSS bridge uses European Commission DSS 6.4 (LGPL-2.1) as the PAdES-B-B engine. Build it with JDK 17+: `mvn -f dss-bridge/pom.xml package`. It uses the Windows-MY/CSP/CNG provider through `MSCAPISignatureToken`; vendor middleware owns the native PIN dialog and the private key never leaves the token/provider.

The Agent performs strict URI dispatch, activation, manifest/source verification, visible field mapping, incremental DSS signing, local cryptographic validation, and idempotent result upload. PR2 deliberately stops at `result_received`: E-Office remains responsible for signer/workflow/document-version finalization. Physical USB Token acceptance is a separate manual test and is not claimed by automated builds.
