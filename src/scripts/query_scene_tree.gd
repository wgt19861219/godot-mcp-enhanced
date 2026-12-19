extends SceneTree

# WA: 2026-12-19 待实测 A:本脚本是在用户的项目里跑的,项目若把 GDScript 警告设成「当成错误」(debug/gdscript/warnings/*=2),
# 原写法会让整个脚本编译失败(Godot 4.5.1 / 4.6.3 / 4.7.2 / 4.8 一致)。下面整文件关掉的是它实际触发的警告标识符,
# 只列四版引擎都认识的;不写 @warning_ignore_end——放在文件末尾本身就是解析错误,不闭合时区域自动到文件末尾。
# 改了写法、冒出别的警告时把它补进来——test/integration/own-scripts-warnings-as-errors-integration.test.ts 会报出来。
# 勿删,见 2026-12-19 日志
@warning_ignore_start(
	"inferred_declaration",
	"shadowed_variable_base_class",
	"unsafe_call_argument",
	"unsafe_method_access",
	"untyped_declaration"
)

# Query scene tree at runtime — returns resolved property values
# Usage: godot --headless --path <project> --script query_scene_tree.gd <json_params>
# Params: { "scene_path": "res://scenes/main.tscn", "max_depth": 5 }

# 2026-12-19 待实测 B 修复：结果/错误标记每次调用由调用方随机生成，令牌经环境变量 GODOT_MCP_SPAWN_MARKER 传入。
# _init() 的第一条语句就采用令牌：读完即擦——autoload 等 project code 要到 _init() 返回之后才初始化，读不到它。
# 此前标记是写死的固定常量，autoload 打印一行同前缀的假结果就能替换返回值（调用方解析时后出现的行胜出）。
# 没传令牌时（照上面的用法手工运行）退回固定标记。
const _SPAWN_MARKER_ENV := "GODOT_MCP_SPAWN_MARKER"
const _HEX_DIGITS := "0123456789abcdef"
var _result_marker := "___MCP_RESULT___"
var _error_marker := "___MCP_ERROR___"


func _init():
	_adopt_spawn_marker()
	var args = OS.get_cmdline_args()
	var script_index = args.find("--script")
	if script_index == -1:
		_output_error("Could not find --script argument")
		quit(1)
		return

	var params_index = script_index + 2
	if args.size() <= params_index:
		_output_error("Usage: godot --headless --script query_scene_tree.gd <json_params>")
		quit(1)
		return

	var params_json = args[params_index]
	var json = JSON.new()
	var error = json.parse(params_json)
	if error != OK:
		_output_error("Failed to parse JSON: " + json.get_error_message())
		quit(1)
		return

	var params = json.get_data()
	var scene_path = params.get("scene_path", "")
	var max_depth = int(params.get("max_depth", 5))

	if scene_path == "":
		_output_error("scene_path is required")
		quit(1)
		return

	# 2026-08-07 审查 P2 修复：过滤 ../ traversal（对齐 godot_operations.gd:761 _sanitize_res_path）。
	scene_path = _sanitize_scene_path(scene_path)

	# Load scene
	var scene_resource = load(scene_path)
	if not scene_resource:
		_output_error("Failed to load scene: " + scene_path)
		quit(1)
		return

	# Instantiate
	var root = scene_resource.instantiate()
	get_root().add_child(root)

	# Walk tree
	var tree_data = _inspect_node(root, 0, max_depth)
	var total = _count_nodes(tree_data)

	_output_result({"root": tree_data, "total_nodes": total, "scene_path": scene_path})
	root.queue_free()

	quit()

func _inspect_node(node: Node, depth: int, max_depth: int) -> Dictionary:
	var result = {
		"name": str(node.name),
		"type": node.get_class(),
		"path": _path_of(node),
		"properties": _get_storage_properties(node),
		"children": []
	}

	if depth < max_depth:
		for child in node.get_children():
			result["children"].append(_inspect_node(child, depth + 1, max_depth))

	return result

# 2026-12-19 修复:本脚本在 _init() 里跑,这时根窗口自己还没进场景树,get_path() 会报
# 「Cannot get path of node as it is not in a scene tree」并返回空路径。沿父链手工拼,结果与进树后的 get_path() 一致。
func _path_of(node: Node) -> String:
	var names = []
	var cur = node
	while cur.get_parent() != null:
		names.push_front(str(cur.name))
		cur = cur.get_parent()
	if names.is_empty():
		return "/root"
	return "/root/" + "/".join(names)

func _get_storage_properties(node: Node) -> Dictionary:
	var props = {}
	for prop in node.get_property_list():
		if prop.usage & PROPERTY_USAGE_STORAGE:
			var val = node.get(prop.name)
			if val != null:
				props[prop.name] = _safe_str(val)
	return props

func _safe_str(val) -> String:
	if val == null:
		return "<null>"
	match typeof(val):
		TYPE_OBJECT:
			if val:
				return "<" + val.get_class() + ">"
			return "<null>"
		TYPE_VECTOR2, TYPE_VECTOR2I:
			return str(val)
		TYPE_VECTOR3, TYPE_VECTOR3I:
			return str(val)
		TYPE_COLOR:
			return str(val)
		TYPE_RECT2, TYPE_RECT2I:
			return str(val)
		TYPE_ARRAY, TYPE_PACKED_INT32_ARRAY, TYPE_PACKED_INT64_ARRAY, \
		TYPE_PACKED_FLOAT32_ARRAY, TYPE_PACKED_FLOAT64_ARRAY, \
		TYPE_PACKED_STRING_ARRAY, TYPE_PACKED_VECTOR2_ARRAY, \
		TYPE_PACKED_VECTOR3_ARRAY, TYPE_PACKED_COLOR_ARRAY:
			return str(val)
		TYPE_DICTIONARY:
			return JSON.stringify(val)
		_:
			return str(val)

func _count_nodes(data: Dictionary) -> int:
	var count = 1
	for child in data.get("children", []):
		count += _count_nodes(child)
	return count

# NOTE: 本脚本由调用方(scene.ts / validation.ts)直接 spawn,不经过 executeGdscript()。标记见顶部的
# _adopt_spawn_marker 说明：调用方每次传随机令牌并按带令牌的标记解析；没传令牌时是固定标记（手工运行）。
func _output_result(data: Dictionary) -> void:
	print(_result_marker + JSON.stringify(data))

func _output_error(msg: String) -> void:
	print(_error_marker + JSON.stringify({"success": false, "error": msg}))


func _adopt_spawn_marker() -> void:
	var token := OS.get_environment(_SPAWN_MARKER_ENV)
	if token.is_empty():
		return
	# 先擦再看：哪怕令牌不合形状，也不把它留在环境里
	OS.set_environment(_SPAWN_MARKER_ENV, "")
	if token.length() != 24:
		return
	for i in token.length():
		if token[i] not in _HEX_DIGITS:
			return
	_result_marker = "___MCP_RESULT_" + token + "___"
	_error_marker = "___MCP_ERROR_" + token + "___"


# 2026-08-07 审查 P2 修复：scene_path traversal 过滤（对齐 godot_operations.gd:761 _sanitize_res_path）。
# 此脚本是独立 spawn 进程，无法跨文件调用，本地副本。改 _sanitize_res_path 时同步此处。
func _sanitize_scene_path(path: String) -> String:
	if path.to_utf8_buffer().has(0) or path.find("%00") != -1:
		return "res://"
	var normalized = path.replace("\\", "/")
	if normalized.find("%") != -1:
		var test = normalized.uri_decode()
		if test != null:
			normalized = test
	if normalized.to_utf8_buffer().has(0) or normalized.find("%00") != -1:
		return "res://"
	var full = normalized if normalized.begins_with("res://") else "res://" + normalized
	var parts = full.substr(6).split("/")
	var result_parts = []
	for part in parts:
		if part == ".." or part == ".":
			continue
		if not part.is_empty():
			result_parts.append(part)
	return "res://" + "/".join(result_parts)
