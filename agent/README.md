# FlowDocker E-Office USB Token Agent

`FlowDocker.EOffice.Agent` is a Windows/.NET 8 desktop agent. It must be installed per machine, configured with the fixed E-Office HTTPS origin, and registered for `flowdocker-eoffice-sign://`. Its background API binds only to `http://127.0.0.1:17873`, accepts only the configured E-Office Origin, and receives only a signing-session reference. It never accepts a host, PDF, JWT, PIN, certificate or file path from either the URI or loopback request.

The included DSS bridge uses European Commission DSS 6.4 (LGPL-2.1) as the PAdES-B-B engine. Build it with JDK 17+: `mvn -f dss-bridge/pom.xml package`. It uses the Windows-MY/CSP/CNG provider through `MSCAPISignatureToken`; vendor middleware owns the native PIN dialog and the private key never leaves the token/provider.

When the Agent is already running, E-Office probes the loopback API and starts signing without a custom-protocol launch. The custom URI is only a fallback to start the Agent. With exactly one eligible certificate the Agent remains in the tray and invokes the provider PIN dialog directly; its main window is shown only when user attention is required.

The Agent performs strict URI dispatch, activation, manifest/source verification, visible field mapping, incremental DSS signing, local cryptographic validation, and idempotent result upload. E-Office remains responsible for signer/workflow/document-version finalization.
