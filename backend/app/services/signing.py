"""
Assinatura digital do ASO com certificado ICP-Brasil A1 (.pfx / .p12).

- `inspect_certificate`: abre o .pfx com a senha (para conferir) e devolve titular e validade.
- `sign_pdf`: assina o PDF no padrão PAdES (o mesmo que o Adobe Reader e o
  verificador do ITI — https://validar.iti.gov.br — reconhecem).

A senha do certificado nunca é gravada: o médico digita ao enviar o arquivo e a
cada assinatura. O arquivo .pfx em si já é cifrado pela própria senha.

Para testes com certificados que não são ICP-Brasil: ALLOW_TEST_CERTIFICATES=true.
"""
import os
from dataclasses import dataclass
from datetime import datetime, timezone
from io import BytesIO

from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.sign import fields, signers


class CertificateError(Exception):
    """Certificado inválido, vencido, senha errada ou não ICP-Brasil."""


@dataclass
class CertInfo:
    subject: str        # nome do titular (CN), ex.: "FULANO DE TAL:12345678900"
    issuer: str
    valid_until: datetime
    icp_brasil: bool


def _name(name, oid) -> str:
    attrs = name.get_attributes_for_oid(oid)
    return attrs[0].value if attrs else ""


def inspect_certificate(pfx: bytes, password: str) -> CertInfo:
    try:
        key, cert, _ = pkcs12.load_key_and_certificates(pfx, password.encode())
    except ValueError as e:
        raise CertificateError("Senha incorreta ou arquivo de certificado inválido (.pfx/.p12)") from e
    if key is None or cert is None:
        raise CertificateError("O arquivo não contém a chave privada e o certificado")
    now = datetime.now(timezone.utc)
    if cert.not_valid_after_utc < now:
        raise CertificateError(f"Certificado vencido em {cert.not_valid_after_utc:%d/%m/%Y}")
    if cert.not_valid_before_utc > now:
        raise CertificateError("Certificado ainda não está válido")
    orgs = [a.value for a in cert.subject.get_attributes_for_oid(NameOID.ORGANIZATION_NAME)]
    icp = any("ICP-Brasil" in o for o in orgs)
    if not icp and os.getenv("ALLOW_TEST_CERTIFICATES", "false").lower() != "true":
        raise CertificateError("O certificado não é ICP-Brasil. Use o certificado digital A1 do médico (e-CPF / e-Médico).")
    return CertInfo(
        subject=_name(cert.subject, NameOID.COMMON_NAME) or cert.subject.rfc4514_string(),
        issuer=_name(cert.issuer, NameOID.COMMON_NAME) or cert.issuer.rfc4514_string(),
        valid_until=cert.not_valid_after_utc.replace(tzinfo=None),
        icp_brasil=icp,
    )


def sign_pdf(pdf: bytes, pfx: bytes, password: str, reason: str, location: str = "Brasil") -> bytes:
    inspect_certificate(pfx, password)  # mensagens de erro claras (senha, validade) antes de assinar
    signer = signers.SimpleSigner.load_pkcs12_data(pfx, other_certs=[], passphrase=password.encode())
    if signer is None:
        raise CertificateError("Não foi possível abrir o certificado com essa senha")
    meta = signers.PdfSignatureMetadata(
        field_name="AssinaturaMedico", md_algorithm="sha256", reason=reason, location=location,
        subfilter=fields.SigSeedSubFilter.PADES,
    )
    out = signers.sign_pdf(IncrementalPdfFileWriter(BytesIO(pdf)), meta, signer=signer)
    return out.getvalue()
