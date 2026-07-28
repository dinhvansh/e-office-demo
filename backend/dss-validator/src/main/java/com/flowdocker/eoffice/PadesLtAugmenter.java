package com.flowdocker.eoffice;

import eu.europa.esig.dss.enumerations.DigestAlgorithm;
import eu.europa.esig.dss.enumerations.SignatureProfile;
import eu.europa.esig.dss.model.FileDocument;
import eu.europa.esig.dss.model.TimestampBinary;
import eu.europa.esig.dss.model.DSSDocument;
import eu.europa.esig.dss.extension.SignedDocumentExtender;
import eu.europa.esig.dss.pades.PAdESSignatureParameters;
import eu.europa.esig.dss.pades.PAdESTimestampParameters;
import eu.europa.esig.dss.spi.x509.tsp.TSPSource;
import eu.europa.esig.dss.spi.validation.CertificateVerifier;
import org.bouncycastle.tsp.TimeStampRequest;
import org.bouncycastle.tsp.TimeStampRequestGenerator;
import org.bouncycastle.tsp.TimeStampResponse;

import java.io.IOException;
import java.nio.file.Path;
import java.security.SecureRandom;

/** Server-side, final-signer-only PAdES-B-LT augmentation. */
public final class PadesLtAugmenter {
  private PadesLtAugmenter() {}

  public static void augment(Path input, Path output) throws Exception {
    PadesProcessorConfig config = PadesProcessorConfig.fromEnvironment();
    if (!config.isLtEnrichmentEnabled()) throw new IllegalArgumentException("PADES_LT_ENRICHMENT_DISABLED");
    config.requireLtConfiguration();
    CommonVerifierFactory.Context context = CommonVerifierFactory.createForLt(config);
    DSSDocument result = augment(new FileDocument(input.toFile()), context.verifier(), new HttpTspSource(context.loader(), config));
    result.save(output.toAbsolutePath().toString());
  }

  static DSSDocument augment(DSSDocument input, CertificateVerifier verifier, TSPSource tspSource) {
    SignedDocumentExtender extender = SignedDocumentExtender.fromDocument(input);
    extender.setCertificateVerifier(verifier);
    extender.setTspSource(tspSource);
    PAdESSignatureParameters parameters = new PAdESSignatureParameters();
    parameters.setDigestAlgorithm(DigestAlgorithm.SHA256);
    parameters.setSignatureTimestampParameters(new PAdESTimestampParameters(DigestAlgorithm.SHA256));
    return extender.extendDocument(SignatureProfile.BASELINE_LT, parameters);
  }

  private static final class HttpTspSource implements TSPSource {
    private final RestrictedDataLoader loader;
    private final PadesProcessorConfig config;
    private final SecureRandom random = new SecureRandom();

    private HttpTspSource(RestrictedDataLoader loader, PadesProcessorConfig config) {
      this.loader = loader;
      this.config = config;
    }

    @Override public TimestampBinary getTimeStampResponse(DigestAlgorithm algorithm, byte[] digest) {
      TimeStampRequest request;
      try {
        TimeStampRequestGenerator generator = new TimeStampRequestGenerator();
        generator.setCertReq(true);
        if (!config.tsaPolicyOid().isBlank()) generator.setReqPolicy(new org.bouncycastle.asn1.ASN1ObjectIdentifier(config.tsaPolicyOid()));
        request = generator.generate(algorithm.getOid(), digest, java.math.BigInteger.valueOf(random.nextLong() & Long.MAX_VALUE));
      } catch (Exception error) {
        throw new IllegalStateException("PADES_TSA_RESPONSE_INVALID", error);
      }
      final byte[] responseBytes;
      try {
        responseBytes = loader.postTsa(config.tsaUrl(), request.getEncoded(), config.tsaUsername(), config.tsaPassword());
      } catch (RestrictedDataLoader.PadesTsaException error) {
        throw error;
      } catch (RuntimeException | IOException error) {
        throw new IllegalStateException("PADES_TSA_UNAVAILABLE", error);
      }
      try {
        return validateTimestampResponse(responseBytes, request);
      } catch (IllegalStateException error) { throw error; }
      catch (Exception error) { throw new IllegalStateException("PADES_TSA_RESPONSE_INVALID", error); }
    }
  }

  static TimestampBinary validateTimestampResponse(byte[] responseBytes, TimeStampRequest request) {
    if (responseBytes == null || responseBytes.length == 0) throw new IllegalStateException("PADES_TSA_RESPONSE_EMPTY");
    try {
      TimeStampResponse response = new TimeStampResponse(responseBytes);
      response.validate(request);
      if (response.getStatus() != 0 && response.getStatus() != 1) throw new IllegalStateException("PADES_TSA_RESPONSE_INVALID");
      if (response.getTimeStampToken() == null) throw new IllegalStateException("PADES_TSA_RESPONSE_EMPTY");
      return new TimestampBinary(response.getTimeStampToken().getEncoded());
    } catch (IllegalStateException error) {
      throw error;
    } catch (Exception error) {
      String message = error.getMessage() == null ? "" : error.getMessage().toLowerCase(java.util.Locale.ROOT);
      if (message.contains("imprint") || message.contains("digest")) throw new IllegalStateException("PADES_TSA_IMPRINT_MISMATCH", error);
      if (message.contains("nonce")) throw new IllegalStateException("PADES_TSA_NONCE_MISMATCH", error);
      throw new IllegalStateException("PADES_TSA_RESPONSE_INVALID", error);
    }
  }
}
