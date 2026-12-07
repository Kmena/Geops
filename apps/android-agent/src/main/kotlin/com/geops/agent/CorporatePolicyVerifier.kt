package com.geops.agent

import java.security.KeyFactory
import java.security.Signature
import java.security.interfaces.RSAPublicKey
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

/** Only a build-pinned server key can confer persistent Corporate capture authority. */
class CorporatePolicyVerifier(publicSpkiBase64: String) {
    private val key = KeyFactory.getInstance("RSA").generatePublic(
        X509EncodedKeySpec(Base64.getDecoder().decode(publicSpkiBase64))).also {
            require(it is RSAPublicKey && it.modulus.bitLength() >= 2048) {
                "corporate_policy_key_too_small" }
        }

    fun verify(snapshot: Snapshot): Boolean = runCatching {
        val payload = Base64.getUrlDecoder().decode(requireNotNull(snapshot.corporateProofPayload))
        val signature = Base64.getUrlDecoder().decode(requireNotNull(snapshot.corporateProofSignature))
        require(payload.size <= 131_072 && signature.size <= 1024)
        val signed = ConfigParser.parse(String(payload, Charsets.UTF_8), snapshot.identity)
        require(signed == snapshot.copy(corporateProofPayload = null,
            corporateProofSignature = null)) { "corporate_payload_mismatch" }
        require(snapshot.corporateTenantId?.let { it.isNotBlank() && it.length <= 128 } == true &&
            snapshot.corporateDecision in setOf("AUTHORIZE", "REVOKE", "NO_CHANGE") &&
            snapshot.corporateContinuity)
        val verifier = Signature.getInstance("SHA256withRSA")
        verifier.initVerify(key)
        verifier.update("GEOPS-CORPORATE-POLICY-V1\n".toByteArray(Charsets.US_ASCII))
        verifier.update(payload)
        verifier.verify(signature)
    }.getOrDefault(false)
}
