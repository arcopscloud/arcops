from setuptools import setup, find_packages

setup(
    name="arcops-cloud",
    version="1.0.0",
    description="Official Python SDK for ArcOps Cloud Platform",
    author="ArcOps Team",
    packages=find_packages(),
    install_requires=[
        "requests>=2.25.0",
        "connectrpc>=0.1.0",
        "protobuf>=4.21.0",
    ],
    python_requires=">=3.8",
)
