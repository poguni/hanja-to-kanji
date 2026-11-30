import sys


def test_python_version():
    assert sys.version_info >= (3, 11)


def test_pipeline_dependencies_import():
    import lxml.etree  # noqa: F401  KANJIDIC2·JMdict XML 파싱
    import yaml  # noqa: F401  tools/rule_defs.yaml
