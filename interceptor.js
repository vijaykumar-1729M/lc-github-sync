(function () {
  function handleCheckPayload(data) {
    if (data && data.state === "SUCCESS" && data.status_msg === "Accepted") {
      window.postMessage(
        {
          source: "LC_GITHUB_SYNC",
          type: "SUBMISSION_ACCEPTED",
          data
        },
        "*"
      );
    }
  }

  // 1. Hook window.fetch
  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    try {
      const url = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
      if (url.includes("/submissions/detail/") && url.includes("/check/")) {
        const cloned = response.clone();
        const result = await cloned.json();
        handleCheckPayload(result);
      }
    } catch (err) {}
    return response;
  };

  // 2. Hook XMLHttpRequest (fallback if LeetCode uses XHR)
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this._lcUrl = typeof url === "string" ? url : "";
    return origOpen.apply(this, [method, url, ...rest]);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener("load", function () {
      try {
        if (
          this._lcUrl &&
          this._lcUrl.includes("/submissions/detail/") &&
          this._lcUrl.includes("/check/")
        ) {
          const result = JSON.parse(this.responseText);
          handleCheckPayload(result);
        }
      } catch (err) {}
    });
    return origSend.apply(this, args);
  };
})();