"""MedGuard's natural-language enquiry agent, packaged for Vertex AI Agent Engine.

Importing `.agent` here is what makes this a package the deploy tarball can carry:
`agent_engines.create(extra_packages=["medguard_agent"])` ships this directory, and the
remote runtime imports it by name.
"""

from . import agent

__all__ = ["agent"]
