//! The usual venues and where they take papers. In `NAMES` a name stands
//! for itself alone ("Science" is not "Science Robotics"); in `SHORT` a word
//! is found anywhere in what was typed ("ICLR 2027", "The 41st AAAI").
//!
//! NOTE: conferences change their system between years. What the user chose
//! before for the same venue comes first, see `service::submissions::venues`.

use crate::entity::submission::VenueKind::{self, Conference, Journal};

pub const OPENREVIEW: &str = "OpenReview";
pub const IEEE: &str = "IEEE";
pub const ACM: &str = "ACM";
const ELSEVIER: &str = "Elsevier";
const SPRINGER: &str = "Springer Nature";
const TAYLOR: &str = "Taylor & Francis";
const WILEY: &str = "Wiley";
const UNKNOWN: &str = "";

type Group = (VenueKind, &'static str, &'static [&'static str]);

/// Words, as `venue::words` cuts them: small letters, no signs. Those with a
/// space are found as words that follow each other.
#[rustfmt::skip]
pub const SHORT: &[Group] = &[
    (Conference, OPENREVIEW, &[
        "iclr", "neurips", "nips", "icml", "aamas", "arr", "acl", "emnlp", "naacl", "eacl",
        "colm", "corl", "uai", "aistats", "cvpr", "iccv", "eccv", "aaai", "midl", "rlc", "log conference",
    ]),
    (Journal, OPENREVIEW, &["tmlr"]),
    (Conference, IEEE, &[
        "icra", "iros", "icassp", "isbi", "embc", "cdc", "infocom", "globecom", "icme", "icip",
        "ismar", "ieee case", "ro man", "smc", "ieee vr", "whc", "haptics symposium",
    ]),
    (Journal, IEEE, &[
        "ra l", "ral", "t ro", "tro", "tpami", "pami", "tnnls", "tip", "tmi", "tase", "t ase",
        "tcyb", "tvcg", "tbme", "jbhi", "tmm", "tcsvt", "tits", "t its", "toh", "tmech", "tie",
        "tii", "tsp", "tac", "tkde", "taffc",
    ]),
    (Conference, ACM, &[
        "chi", "uist", "siggraph", "sigir", "cikm", "cscw", "ubicomp", "mobicom", "sensys", "sigmod",
    ]),
    (Journal, ACM, &["imwut", "tochi", "tog", "tosem", "csur"]),
    (Conference, SPRINGER, &["miccai", "icpr", "eurohaptics", "ipmi", "ecml", "pakdd", "accv"]),
    (Journal, SPRINGER, &["ijcv", "jaamas", "ijcars"]),
    (Journal, ELSEVIER, &["eswa", "eaai", "cviu", "cmpb", "cbm", "fgcs"]),
    // The kind is sure, where to send it is not.
    (Conference, UNKNOWN, &[
        "ijcai", "rss", "hri", "kdd", "www", "ecai", "wacv", "bmvc", "interspeech", "icaps",
        "coling", "wsdm", "recsys", "icann", "ijcnn", "gecco",
    ]),
    (Journal, UNKNOWN, &["jmlr", "ijrr", "tacl", "jair", "pnas"]),
];

#[rustfmt::skip]
pub const NAMES: &[Group] = &[
    (Conference, OPENREVIEW, &[
        "acl rolling review", "international conference on learning representations",
        "international conference on machine learning", "neural information processing systems",
        "conference on neural information processing systems", "conference on robot learning",
        "conference on language modeling",
    ]),
    (Journal, OPENREVIEW, &["transactions on machine learning research"]),
    (Journal, IEEE, &["robotics and automation letters", "proceedings of the ieee"]),
    (Journal, ELSEVIER, &[
        "medical image analysis", "pattern recognition", "pattern recognition letters",
        "neurocomputing", "neural networks", "expert systems with applications",
        "knowledge based systems", "information fusion", "information sciences",
        "artificial intelligence", "engineering applications of artificial intelligence",
        "robotics and autonomous systems", "automatica", "neuroimage", "applied soft computing",
        "computers in biology and medicine", "computer methods and programs in biomedicine",
        "computerized medical imaging and graphics", "biomedical signal processing and control",
        "signal processing", "computer vision and image understanding",
        "image and vision computing", "computer networks", "future generation computer systems",
        "computers and graphics", "computers in human behavior", "mechatronics",
        "international journal of human computer studies", "control engineering practice",
        "artificial intelligence in medicine", "speech communication", "displays", "cell",
        "neuron", "the lancet", "lancet", "patterns", "iscience", "applied energy", "energy",
    ]),
    (Journal, SPRINGER, &[
        "nature", "scientific reports", "scientific data", "machine learning",
        "autonomous robots", "autonomous agents and multi agent systems",
        "international journal of computer vision", "artificial intelligence review",
        "applied intelligence", "neural computing and applications", "virtual reality",
        "international journal of computer assisted radiology and surgery",
        "journal of intelligent and robotic systems", "data mining and knowledge discovery",
        "international journal of social robotics", "multimedia tools and applications",
        "intelligent service robotics", "neural processing letters", "cognitive computation",
        "journal of medical systems", "surgical endoscopy", "european radiology",
        "medical and biological engineering and computing",
    ]),
    (Journal, TAYLOR, &[
        "advanced robotics", "international journal of control", "ergonomics",
        "international journal of human computer interaction", "applied artificial intelligence",
        "international journal of production research", "international journal of remote sensing",
        "behaviour and information technology", "connection science", "human computer interaction",
    ]),
    (Journal, WILEY, &[
        "journal of field robotics", "advanced materials", "advanced science",
        "advanced intelligent systems", "advanced functional materials", "medical physics",
        "advanced healthcare materials", "advanced materials technologies",
        "magnetic resonance in medicine", "human brain mapping", "computer graphics forum",
        "small", "angewandte chemie", "expert systems", "journal of magnetic resonance imaging",
        "international journal of robust and nonlinear control", "nmr in biomedicine",
    ]),
    (Journal, ACM, &["journal of the acm", "communications of the acm"]),
    // Publishers of their own; the user can name them.
    (Journal, "SAGE", &[
        "international journal of robotics research",
        "the international journal of robotics research",
    ]),
    (Journal, "AAAS", &["science", "science robotics", "science advances"]),
    (Journal, "PLOS", &["plos one", "plos computational biology", "plos biology"]),
    (Journal, "MDPI", &["sensors", "applied sciences", "remote sensing", "robotics", "electronics"]),
    (Journal, "Oxford", &["bioinformatics"]),
    (Journal, "Cambridge", &["robotica"]),
    (Journal, "MIT Press", &["neural computation", "computational linguistics"]),
    (Journal, UNKNOWN, &["journal of machine learning research"]),
];

/// Where a submission is seen at, by a word of the venue's name. Only what is
/// the same for all: most journals have an address of their own at
/// ScholarOne or Editorial Manager.
#[rustfmt::skip]
pub const SITES: &[(&str, &[&str])] = &[
    ("https://ras.papercept.net", &["ra l", "ral", "icra", "iros", "robotics and automation letters"]),
    ("https://new.precisionconference.com", &["chi", "uist", "cscw"]),
    ("https://www.editorialmanager.com/pone", &["plos one"]),
];

/// The same, by publisher.
#[rustfmt::skip]
pub const PUBLISHER_SITES: &[(&str, &str)] = &[
    (OPENREVIEW, "https://openreview.net"),
    ("MDPI", "https://susy.mdpi.com"),
];

/// A series is known by how it begins, or by a word its publisher adds.
#[rustfmt::skip]
pub const BEGINS: &[(&str, &str)] = &[
    ("nature ", SPRINGER), ("communications biology", SPRINGER), ("npj ", SPRINGER),
    ("communications medicine", SPRINGER), ("communications engineering", SPRINGER),
    ("bmc ", SPRINGER), ("the lancet ", ELSEVIER), ("lancet ", ELSEVIER),
    ("frontiers in ", "Frontiers"), ("physical review ", "APS"),
];
