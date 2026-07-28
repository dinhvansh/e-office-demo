package com.flowdocker.eoffice;

import eu.europa.esig.dss.model.signature.SignatureCryptographicVerification;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class PadesValidatorCryptoTest {
  @Test void cryptographicValidityDoesNotUseAdesOverallValidity() {
    SignatureCryptographicVerification valid = new SignatureCryptographicVerification();
    valid.setReferenceDataFound(true);
    valid.setReferenceDataIntact(true);
    valid.setSignatureIntact(true);
    assertTrue(PadesValidator.isCryptographicallyValid(valid));

    SignatureCryptographicVerification invalid = new SignatureCryptographicVerification();
    invalid.setReferenceDataFound(true);
    invalid.setReferenceDataIntact(false);
    invalid.setSignatureIntact(true);
    assertFalse(PadesValidator.isCryptographicallyValid(invalid));
    assertFalse(PadesValidator.isCryptographicallyValid((SignatureCryptographicVerification) null));
  }
}
