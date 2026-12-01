@tool
extends McpTestSuite

## save_scene 显式路径守卫(2026-12-01 符号链接对照测试后续)。
## 纯函数测试:直接调 scene_commands.gd 的 validate_save_path,不依赖活动场景。
## 真实路径(符号链接、junction)的校验在 TS 侧(core/routed-path-params.ts),这里只锁字面检查。

const SceneCommandsScript := preload("res://addons/godot_mcp_server/commands/scene_commands.gd")


func suite_name() -> String:
	return "save_scene_path_guard"


func suite_setup(_ctx: Dictionary) -> void:
	pass


func test_empty_path_is_allowed() -> void:
	assert_true(SceneCommandsScript.validate_save_path("").is_empty(), "空路径应放行")


func test_res_path_inside_project_is_accepted() -> void:
	var r: Dictionary = SceneCommandsScript.validate_save_path("res://scenes/a.tscn")
	assert_eq(r.get("path", ""), "res://scenes/a.tscn")


func test_dotdot_segment_is_rejected() -> void:
	var r: Dictionary = SceneCommandsScript.validate_save_path("res://../outside/probe.tscn")
	assert_has_key(r, "error")
	assert_eq(int(r.error.code), -32004)


func test_absolute_path_outside_project_is_rejected() -> void:
	# 先化简,保证路径里没有 .. 段,测的才是「项目外」这个条件
	var outside: String = (
		ProjectSettings
		. globalize_path("res://")
		. path_join("..")
		. simplify_path()
		. path_join("outside")
		. path_join("x.tscn")
	)
	assert_has_key(SceneCommandsScript.validate_save_path(outside), "error")


func test_absolute_path_inside_project_is_localized() -> void:
	var abs_inside: String = ProjectSettings.globalize_path("res://scenes/a.tscn")
	var r: Dictionary = SceneCommandsScript.validate_save_path(abs_inside)
	assert_eq(r.get("path", ""), "res://scenes/a.tscn")


func test_user_scheme_is_rejected() -> void:
	assert_has_key(SceneCommandsScript.validate_save_path("user://save/x.tscn"), "error")
