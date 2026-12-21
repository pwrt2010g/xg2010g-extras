(function ($) {

    // 修复某些插件导致在https下env(safe-area-inset-bottom)为0的情况
    var url = self.location.href; 
    if ((/(iPhone|iPad|iPod|iOS|Mac|Macintosh)/i.test(navigator.userAgent)) && url.indexOf("openclash") != -1 ) {
        var oMeta = document.createElement('meta');
        oMeta.content = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=0,viewport-fit=cover';
        oMeta.name = 'viewport';
        document.getElementsByTagName('head')[0].appendChild(oMeta);
    }

		// 设置indicators图标，(放在menu script执行之前passwall某些代码错误中断导致失败)
		document.getElementById("indicators").addEventListener('DOMSubtreeModified', function () {
			var child = document.getElementById("indicators");
			if (child.firstElementChild.getAttribute("data-indicator") != "uci-changes") {
				child.firstElementChild.textContent = eval("'\ue6b9'")
			}
		}, false);

		// 监听窗口大小，动态设置header box阴影长度
        $(window).resize( function  () {
			if (window.innerWidth <= 992) {
				$("header").css("box-shadow",   "0 2px 4px rgb(0 0 0 / 8%)")
			} else {
				$("header").css("box-shadow",   "17rem 2px 4px rgb(0 0 0 / 8%)")
			}
        });
})(jQuery);
(function () {
  var GROUPS = {};

  function addGroups(nav) {
    Array.prototype.forEach.call(nav.children, function (li) {
      var a = li.querySelector('a');
      var key = a && a.getAttribute('data-title');
      if (!key || !GROUPS[key])
        return;
      var prev = li.previousElementSibling;
      if (prev && prev.classList && prev.classList.contains('nav-group-title'))
        return;
      var head = document.createElement('li');
      head.className = 'nav-group-title';
      head.textContent = GROUPS[key];
      li.parentNode.insertBefore(head, li);
    });
  }

  function renderCrumbs() {
    var header = document.querySelector('header .container');
    if (!header)
      return;
    var box = document.getElementById('crumbs');
    var nav = document.querySelector('#mainmenu .nav');
    if (!document.body.classList.contains('logged-in') || !nav) {
      if (box && box.parentNode)
        box.parentNode.removeChild(box);
      return;
    }
    var labels = [];
    Array.prototype.forEach.call(nav.querySelectorAll('a.active'), function (a) {
      var t = (a.textContent || '').trim();
      if (t && labels.indexOf(t) === -1)
        labels.push(t);
    });
    var tab = document.querySelector('#tabmenu li.active > a, #tabmenu a.active');
    if (tab) {
      var tt = (tab.textContent || '').trim();
      if (tt && labels.indexOf(tt) === -1)
        labels.push(tt);
    }
    if (!labels.length) {
      var h2 = document.querySelector('#maincontent h2');
      if (h2 && h2.textContent.trim())
        labels.push(h2.textContent.trim());
    }
    labels = labels.slice(0, 4);
    if (!labels.length) {
      if (box && box.parentNode)
        box.parentNode.removeChild(box);
      return;
    }
    if (!box) {
      box = document.createElement('div');
      box.id = 'crumbs';
      header.appendChild(box);
    }
    while (box.firstChild)
      box.removeChild(box.firstChild);
    labels.forEach(function (t, i) {
      if (i) {
        var sep = document.createElement('span');
        sep.className = 'crumb-sep';
        sep.textContent = '\u203a';
        box.appendChild(sep);
      }
      var crumb = document.createElement('span');
      crumb.className = 'crumb';
      crumb.textContent = t;
      box.appendChild(crumb);
    });
  }

  function removeMenuItems(nav) {
    Array.prototype.forEach.call(nav.querySelectorAll('a[data-title="Dashboard"]'), function (a) {
      var li = a.closest('li');
      if (li && li.parentNode === nav && li.parentNode)
        li.parentNode.removeChild(li);
    });
  }

  function refresh() {
    var nav = document.querySelector('#mainmenu .nav');
    if (nav) {
      removeMenuItems(nav);
      addGroups(nav);
    }
    renderCrumbs();
  }

  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', refresh);
  else
    refresh();

  var mo = new MutationObserver(function () { refresh(); });
  ['mainmenu', 'tabmenu'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el)
      mo.observe(el, { childList: true, subtree: true });
  });
  window.addEventListener('load', function () {
    refresh();
    setTimeout(refresh, 600);
  });
})();
