import re
import unicodedata

# Auxiliary / non-engineering facility markers blocked even on Gazetteer hits (Stage 3 Guard)
AUXILIARY_FACILITY_MARKERS = [
    "bodega", "almacen ", "almacén ", "deportivo", "club ", "tienda",
    "dist ", "distribuidor", "comedor", "caseta", "estacionamiento",
    "taller de servicio", "oficina de ventas", "sindicato", "caja de ahorro",
    "enfermeria", "enfermería", "consultorio", "promotora", "residencial",
]

RD_OVERRIDE_MARKERS = [
    "r&d", "i+d", "design", "diseno", "diseño", "centro de desarrollo",
    "labs", "laboratorio", "ingenieria", "ingeniería", "research",
    "technology center", "centro tecnologico", "centro tecnológico",
]

CORPORATE_SUFFIX_RE = re.compile(
    r"\b("
    r"s\.?\s*a\.?\s*p\.?\s*i\.?|"
    r"s\.?\s*a\.?\s*b\.?|"
    r"s\.?\s*de\s*r\.?\s*l\.?|"
    r"s\.?\s*a\.?\s*s\.?|"
    r"s\.?\s*n\.?\s*c\.?|"
    r"s\.?\s*a\.?|"
    r"s\.?\s*c\.?|"
    r"a\.?\s*c\.?|"
    r"de\s*c\.?\s*v\.?|"
    r"m\.?\s*i\.?"
    r")\b",
    re.IGNORECASE,
)

ABBREVIATION_EXPANSIONS = [
    (re.compile(r"\bing\b"), "ingenieria"),
    (re.compile(r"\bsist\b"), "sistemas"),
    (re.compile(r"\btecn\b"), "tecnologia"),
    (re.compile(r"\baut\b"), "automatizacion"),
    (re.compile(r"\bind\b"), "industrial"),
    (re.compile(r"\beq\b"), "equipo"),
    (re.compile(r"\belect\b"), "electronica"),
    (re.compile(r"\bdes\b"), "desarrollo"),
    (re.compile(r"\bcom\b"), "comunicaciones"),
]


def normalize_entity_name(raw: str, expand_abbrevs: bool = True) -> str:
    if not isinstance(raw, str) or not raw:
        return ""
    s = unicodedata.normalize("NFKD", raw).encode("ascii", "ignore").decode("ascii").lower()
    s = re.sub(r"[.,;:\-\"/()&'+]", " ", s)
    s = CORPORATE_SUFFIX_RE.sub(" ", s)
    if expand_abbrevs:
        for pat, repl in ABBREVIATION_EXPANSIONS:
            s = pat.sub(repl, s)
    return re.sub(r"\s+", " ", s).strip()


# Structured Constrained Gazetteer (Stage 3)
GAZETTEER_RULES = [
    # --- Multi-Vertical & Automotive / Aerospace Engineering ---
    {
        "brand_id": "continental",
        "aliases": [r"\bcontinental automotive\b", r"\bcontinental tire\b", r"\bconti automotive\b"],
        "match_scope": "any",
        "allowed_scian_prefixes": ["334", "336", "5413", "5415", "5417", "551"],
        "scian_to_vertical": {"5415": "ia-datos", "334": "electronica"},
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "bosch",
        "aliases": [r"\brobert bosch\b", r"\bbosch\b", r"\bbosch rexroth\b"],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["333", "334", "335", "336", "435", "5413", "5415", "5417", "551"],
        "scian_to_vertical": {
            "5415": "ia-datos",
            "333": "automatizacion-robotica",
            "335": "automatizacion-robotica",
            "435": "automatizacion-robotica",
            "334": "electronica",
        },
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "aptiv",
        "aliases": [r"\baptiv\b", r"\bdelphi automotive\b"],
        "match_scope": "any",
        "allowed_scian_prefixes": ["334", "336", "5413", "5415", "5417", "551"],
        "scian_to_vertical": {"5415": "ia-datos"},
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "harman",
        "aliases": [r"\bharman\b"],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["334", "336", "5415", "5417"],
        "scian_to_vertical": {"5415": "ia-datos", "334": "electronica"},
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "valeo",
        "aliases": [r"\bvaleo\b"],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["334", "335", "336", "5413", "5417"],
        "scian_to_vertical": {},
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "visteon",
        "aliases": [r"\bvisteon\b"],
        "match_scope": "any",
        "allowed_scian_prefixes": ["334", "336", "5413", "5415", "5417"],
        "scian_to_vertical": {},
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "zf",
        "aliases": [r"\bzf\b", r"\bzf suspension\b", r"\bzf friedrichshafen\b"],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["334", "336", "5413", "5417"],
        "scian_to_vertical": {},
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "borgwarner",
        "aliases": [r"\bborgwarner\b"],
        "match_scope": "any",
        "allowed_scian_prefixes": ["334", "335", "336", "5413", "5417"],
        "scian_to_vertical": {},
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "magna",
        "aliases": [r"\bmagna\b"],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["336", "5413", "5417"],
        "scian_to_vertical": {},
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "hella_forvia_denso_nemak",
        "aliases": [r"\bhella automotive\b", r"\bforvia\b", r"\bfaurecia\b", r"\bdenso mexico\b", r"\bnemak\b", r"\bbrose\b"],
        "match_scope": "any",
        "allowed_scian_prefixes": ["334", "335", "336", "5413", "5417"],
        "scian_to_vertical": {},
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "auto_oems",
        "aliases": [
            r"\bford motor\b", r"\bgeneral motors\b", r"\bnissan mexicana\b",
            r"\bvolkswagen de mexico\b", r"\baudi mexico\b", r"\bbmw slp\b",
            r"\btoyota motor manufacturing\b", r"\bstellantis\b", r"\bteslamex\b",
            r"\bdaimler vehiculos\b",
        ],
        "match_scope": "any",
        "allowed_scian_prefixes": ["336", "5413", "5415", "5417", "551"],
        "scian_to_vertical": {"5415": "ia-datos"},
        "default_vertical": "automotriz-aeroespacial",
    },
    {
        "brand_id": "aerospace_leaders",
        "aliases": [
            r"\bge aerospace\b", r"\bgeneral electric\b", r"\bsafran\b",
            r"\bbombardier\b", r"\bhoneywell aeroespacial\b", r"\bhoneywell aerospace\b",
            r"\bgoodrich aerospace\b", r"\bcollins aerospace\b", r"\bairbus\b",
            r"\bindustria de turbo propulsores\b",
        ],
        "match_scope": "any",
        "allowed_scian_prefixes": ["333", "334", "336", "5413", "5415", "5417", "551"],
        "scian_to_vertical": {"5415": "ia-datos"},
        "default_vertical": "automotriz-aeroespacial",
    },

    # --- Semiconductors, Electronics & Instrumentation ---
    {
        "brand_id": "semiconductors",
        "aliases": [
            r"\bintel tecnologia\b", r"\bnxp semiconductors\b", r"\bfreescale\b",
            r"\btexas instruments\b", r"\binfineon\b", r"\bstmicroelectronics\b",
            r"\bmicrochip technology\b", r"\banalog devices\b", r"\bskyworks solutions\b",
            r"\bqorvo\b", r"\bqualcomm\b",
        ],
        "match_scope": "any",
        "allowed_scian_prefixes": ["334", "435", "517", "5413", "5415", "5417", "551"],
        "scian_to_vertical": {"517": "fintech-telecom"},
        "default_vertical": "electronica",
    },
    {
        "brand_id": "ems_hardware",
        "aliases": [
            r"\bfoxconn\b", r"\bfih mexico\b", r"\bjabil\b", r"\bflextronics\b",
            r"\bsanmina\b", r"\bcelestica\b", r"\bpegatron\b", r"\bwistron\b",
            r"\binventec\b", r"\bquanta computer\b", r"\bcompal\b",
            r"\bsamsung electronics\b", r"\blg electronics\b", r"\bhoneywell\b",
            r"\bkeysight\b", r"\bnational instruments\b", r"\btrimble\b",
        ],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["334", "335", "336", "3391", "5413", "5415", "5417", "551"],
        "scian_to_vertical": {"3364": "automotriz-aeroespacial", "5415": "ia-datos"},
        "default_vertical": "electronica",
    },

    # --- Robotics, Industrial Automation & Vision ---
    {
        "brand_id": "robotics_automation",
        "aliases": [
            r"\bfanuc\b", r"\bkuka\b", r"\byaskawa\b", r"\buniversal robots\b",
            r"\bomron\b", r"\bkeyence\b", r"\bcognex\b", r"\bfesto\b",
            r"\brockwell automation\b", r"\ballen bradley\b", r"\bbeckhoff\b",
            r"\bballuff\b", r"\bifm efector\b", r"\bpilz\b", r"\bturck\b",
            r"\bpepperl\b", r"\bsmc corporation\b", r"\bhiwin\b", r"\bschunk\b",
            r"\bdematic\b", r"\bvanderlande\b", r"\bdaifuku\b", r"\bswisslog\b",
        ],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["333", "334", "335", "435", "5413", "5415", "5417", "551"],
        "scian_to_vertical": {},
        "default_vertical": "automatizacion-robotica",
    },
    {
        "brand_id": "abb_siemens_schneider_mitsubishi",
        "aliases": [
            r"\babb mexico\b", r"\babb electrical\b", r"\bsiemens\b",
            r"\bschneider electric\b", r"\bmitsubishi electric\b",
        ],
        "match_scope": "any",
        "allowed_scian_prefixes": ["333", "334", "335", "435", "5413", "5415", "5417", "551"],
        "scian_to_vertical": {"5415": "ia-datos", "334": "electronica"},
        "default_vertical": "automatizacion-robotica",
    },

    # --- AI, Data, Cloud & Global Software Engineering ---
    {
        "brand_id": "software_ai_giants",
        "aliases": [
            r"\boracle de mexico\b", r"\boracle\b", r"\bwizeline\b", r"\bglobant\b",
            r"\bluxoft\b", r"\bepam\b", r"\bencora\b", r"\bsofttek\b",
            r"\bglobal hitss\b", r"\bhitss solutions\b", r"\bkio networks\b",
            r"\btata consultancy\b", r"\binfosys\b", r"\bcognizant\b", r"\baccenture\b",
            r"\bibm de mexico\b", r"\bmicrosoft mexico\b", r"\bgoogle mexico\b",
            r"\bgoogle operaciones\b", r"\bnvidia\b", r"\bsnowflake\b", r"\bdatabricks\b",
            r"\bneoris\b", r"\bbairesdev\b", r"\bunosquare\b", r"\bimproving\b",
            r"\bitjuana\b", r"\bapex systems\b", r"\bthoughtworks\b", r"\bendava\b",
            r"\bntt data\b", r"\bcapgemini\b",
        ],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["511", "513", "518", "519", "5415", "5416", "5417", "551"],
        "scian_to_vertical": {},
        "default_vertical": "ia-datos",
    },

    # --- Logistics, Supply-Chain & E-Commerce Tech ---
    {
        "brand_id": "logistics_retail_tech",
        "aliases": [
            r"\bmercadolibre\b", r"\bmercado libre\b", r"\bderemate\b",
            r"\bservicios comerciales amazon\b", r"\bamazon mexico\b",
            r"\bdigital femsa\b", r"\bkavak\b", r"\brappi\b",
            r"\buber mexico\b", r"\bdidi mobility\b", r"\b99 minutos\b",
            r"\bskydropx\b", r"\bblue yonder\b", r"\bdhl supply chain\b",
            r"\bkuehne nagel\b", r"\bkuehne\b", r"\bceva logistics\b",
            r"\bdb schenker\b", r"\bexpeditors\b", r"\bmaersk\b",
        ],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["488", "492", "493", "518", "519", "5415", "551"],
        "scian_to_vertical": {"5415": "logistica-retail", "518": "logistica-retail"},
        "default_vertical": "logistica-retail",
    },
    {
        "brand_id": "ryder_strict",
        "aliases": [r"\bryder sistema\b", r"\bryder de mexico\b", r"\bryder integrated\b"],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["488", "493", "5415"],
        "scian_to_vertical": {},
        "default_vertical": "logistica-retail",
    },

    # --- FinTech & Telecom Infrastructure ---
    {
        "brand_id": "fintech_telecom_leaders",
        "aliases": [
            r"\bnu mexico financiera\b", r"\bnubank\b", r"\bpayclip\b", r"\bbitso\b",
            r"\bkonfio\b", r"\breal amino dal\b", r"\bkueski\b", r"\bstori\b",
            r"\bcovalto\b", r"\bconekta\b", r"\bopenpay\b", r"\bstripe payments\b",
            r"\bpaypal mexico\b", r"\bmercadopago\b", r"\bpromocion y operacion\b",
            r"\be global\b", r"\bericsson\b", r"\bnokia\b", r"\bhuawei technologies\b",
            r"\bcisco systems\b", r"\bciena\b", r"\bamdocs\b",
        ],
        "match_scope": "raz_social_or_strict_scian",
        "allowed_scian_prefixes": ["3342", "513", "517", "518", "522", "523", "5415", "5417", "551"],
        "scian_to_vertical": {},
        "default_vertical": "fintech-telecom",
    },
]

# Precompile regexes on import
for _rule in GAZETTEER_RULES:
    _rule["_compiled"] = re.compile("|".join(_rule["aliases"]), re.IGNORECASE)


def evaluate_gazetteer(nom_estab: str, raz_social: str, codigo_act: str, min_emp: int):
    """
    Returns (brand_id, assigned_vertical, rejected_as_auxiliary)
    """
    code = str(codigo_act or "").strip()
    nom_low = f" {(nom_estab or '').lower()} "
    raz_norm = normalize_entity_name(raz_social, expand_abbrevs=False)
    nom_norm = normalize_entity_name(nom_estab, expand_abbrevs=False)
    both_norm = f"{nom_norm} {raz_norm}".strip()

    has_aux_marker = any(m in nom_low for m in AUXILIARY_FACILITY_MARKERS)
    has_rd_marker = any(m in nom_low for m in RD_OVERRIDE_MARKERS)

    for rule in GAZETTEER_RULES:
        allowed_prefixes = tuple(rule["allowed_scian_prefixes"])
        scian_ok = code.startswith(allowed_prefixes)
        if not scian_ok:
            continue

        if rule["match_scope"] == "raz_social_or_strict_scian":
            matched = bool(rule["_compiled"].search(raz_norm) or rule["_compiled"].search(both_norm))
        else:
            matched = bool(rule["_compiled"].search(both_norm))

        if matched:
            # Post-Gazetteer Auxiliary Guard
            if has_aux_marker and not has_rd_marker:
                return rule["brand_id"], None, True
            if min_emp < 11 and not has_rd_marker:
                return rule["brand_id"], None, True

            assigned = rule["default_vertical"]
            for pref, vert in rule["scian_to_vertical"].items():
                if code.startswith(pref):
                    assigned = vert
                    break
            return rule["brand_id"], assigned, False

    return None, None, False
