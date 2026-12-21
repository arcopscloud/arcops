from setuptools import setup, find_packages

setup(
    name="arcops",
    version="1.0.2",
    description="Official Python SDK for ArcOps Cloud Platform",
    author="ArcOps Team",
    url="https://arcopscloud.in",
    packages=find_packages(exclude=["tests", "tests.*"]),
    install_requires=[
        "requests>=2.25.0",
    ],
    python_requires=">=3.8",
    classifiers=[
        "Programming Language :: Python :: 3",
        "License :: OSI Approved :: MIT License",
        "Operating System :: OS Independent",
    ],
)
