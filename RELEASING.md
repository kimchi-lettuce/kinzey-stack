# Releasing the stack

Apps consume this package as a **git dependency pinned to a tag**:

    "@kinzey/stack": "github:kimchi-lettuce/kinzey-stack#v0.2.0"

That is the whole reason this file exists. A commit here is not visible to an app
until it is pushed, tagged, and the app's pin is bumped. Local development hides
this completely: an app next door with a `link:` sees every edit instantly, and an
app with a tag pin sees nothing until you release.

## The loop

```sh
# in the stack
git push origin main
git tag v0.2.1        # or v0.3.0 if it breaks an app
git push origin v0.2.1

# in each app that wants it
#   "@kinzey/stack": "github:kimchi-lettuce/kinzey-stack#v0.2.1"
pnpm install          # refreshes the lockfile and the tarball in .pnpm
```

## Rules

1. **Tag from `main`, after the change is pushed.** A tag that points at an unpushed
   commit installs nothing, and the error names the tag, not the cause.
2. **Bump the pin in every app that needs it.** Tags are not ranges; an app stays on
   the old code until someone edits its `package.json`. This is the failure that
   bites: a fix exists, is released, and one app is still on the previous tag.
3. **A breaking change gets a minor bump**, so the version says what the commit
   message said.
4. **Confirm the tag contains the commit you think it does:**
   `git merge-base --is-ancestor <sha> v0.2.1 && echo ok`. Cheap, and it is the
   difference between a fix deployed and a fix believed.

## What this costs

The live-editing property is gone for apps on a tag: fix a bug in the stack, then
push, tag, bump, install, and only then rebuild the app. That is the price of
`pnpm install` working anywhere other than the machine where the checkout sits next
door. See `DECISIONS.md`, "The git dependency has arrived".

## If an app needs an unreleased commit

Pin a commit instead of a tag: `#<sha>`. Useful for testing a fix across two repos
in one sitting, and worth replacing with a tag before it is forgotten, because a
commit pin is invisible to anyone reading the version number.
